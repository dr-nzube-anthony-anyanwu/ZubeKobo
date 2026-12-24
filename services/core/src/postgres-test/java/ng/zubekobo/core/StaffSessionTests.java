package ng.zubekobo.core;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.postgresql.PostgreSQLContainer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class StaffSessionTests {
    static Flyway migrations(PostgreSQLContainer db, String target) {
        return Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                .initSql("SET ROLE zk_staff_owner").defaultSchema("staff").createSchemas(false)
                .locations("classpath:db/staff").target(target).cleanDisabled(true).load();
    }

    @Test
    void resolvesOnlyCurrentMfaSessionsAndRechecksCommittedChanges() throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            try (var owner = db.createConnection(""); var sql = owner.createStatement();
                 var reader = db.createConnection(""); var check = reader.createStatement()) {
                sql.execute(Files.readString(Path.of("../../infra/staff-roles.sql")));
                assertThat(migrations(db, "1").migrate().migrationsExecuted).isOne();
                var actor = UUID.randomUUID();
                sql.execute("SET ROLE zk_staff_owner");
                sql.execute("INSERT INTO staff.principal(id) VALUES ('" + actor + "')");
                sql.execute("RESET ROLE");
                sql.execute(Files.readString(Path.of("../../infra/staff-session-role.sql")));
                sql.execute(Files.readString(Path.of("../../infra/staff-auth-role.sql")));
                var latest = migrations(db, "latest");
                assertThat(latest.migrate().migrationsExecuted).isEqualTo(3); // staff V2–V4
                latest.validate();
                assertThat(latest.migrate().migrationsExecuted).isZero();

                sql.execute("SET ROLE zk_staff_owner");
                check.execute("SET ROLE zk_staff_session_reader");
                denied(() -> check.execute("SELECT * FROM staff.login_session"));
                denied(() -> check.execute("UPDATE staff.principal SET status='ACTIVE'"));
                denied(() -> check.execute("UPDATE staff.login_session SET mfa_at=now()"));
                denied(() -> check.execute("SELECT * FROM staff.access_audit"));

                var first = issue(owner, "1 minute", "1 minute", true);
                assertThat(resolve(reader, first)).isNull(); // pending principal
                sql.executeUpdate("UPDATE staff.principal SET status='ACTIVE'");
                assertThat(resolve(reader, first)).isNull(); // activation must invalidate older sessions
                assertThat(resolve(reader, UUID.randomUUID())).isNull();
                assertThat(resolve(reader, issue(owner, "1 minute", "1 minute", false))).isNull();
                assertThat(resolve(reader, issue(owner, "10 minutes", "10 minutes", true))).isNull();
                assertThat(resolve(reader, issue(owner, "4 hours", "1 minute", true))).isNull();

                var current = issue(owner, "1 minute", "1 minute", true);
                var other = issue(owner, "2 minutes", "1 minute", true);
                assertThat(resolve(reader, current)).isEqualTo(actor);
                try (var revoke = owner.prepareStatement("""
                        UPDATE staff.login_session SET revoked_at=now() WHERE token_hash=sha256(uuid_send(?))
                        """)) {
                    revoke.setObject(1, current);
                    assertThat(revoke.executeUpdate()).isOne();
                }
                assertThat(resolve(reader, current)).isNull();
                assertThat(resolve(reader, other)).isEqualTo(actor);
                sql.executeUpdate("UPDATE staff.principal SET grant_version=grant_version+1");
                assertThat(resolve(reader, other)).isNull();
                var rollback = assertThrows(SQLException.class, () ->
                        sql.executeUpdate("UPDATE staff.principal SET grant_version=grant_version-1"));
                assertThat(rollback.getSQLState()).isEqualTo("23514");
                assertThat(resolve(reader, other)).isNull();
                var fresh = issue(owner, "1 minute", "1 minute", true);
                assertThat(resolve(reader, fresh)).isEqualTo(actor);
                sql.executeUpdate("UPDATE staff.principal SET status='REVOKED'");
                assertThat(resolve(reader, fresh)).isNull();
                for (String role : new String[]{"zk_runtime", "zk_staff_audit_writer"}) {
                    check.execute("SET ROLE " + role);
                    denied(() -> resolve(reader, fresh));
                }
            }
        }
    }

    private static UUID issue(Connection owner, String age, String idle, boolean mfa) throws SQLException {
        var key = UUID.randomUUID();
        try (var insert = owner.prepareStatement("""
                INSERT INTO staff.login_session(actor_id,token_hash,grant_version,issued_at,last_seen_at,mfa_at)
                SELECT id,sha256(uuid_send(?)),grant_version,now()-?::interval,now()-?::interval,
                       CASE WHEN ? THEN now()-?::interval END FROM staff.principal
                """)) {
            insert.setObject(1, key);
            insert.setString(2, age);
            insert.setString(3, idle);
            insert.setBoolean(4, mfa);
            insert.setString(5, age);
            assertThat(insert.executeUpdate()).isOne();
        }
        return key;
    }

    private static UUID resolve(Connection reader, UUID key) throws SQLException {
        try (var query = reader.prepareStatement("SELECT staff.current_actor(sha256(uuid_send(?)))")) {
            query.setObject(1, key);
            try (var rows = query.executeQuery()) {
                assertThat(rows.next()).isTrue();
                return rows.getObject(1, UUID.class);
            }
        }
    }

    private static void denied(org.junit.jupiter.api.function.Executable statement) {
        assertThat(assertThrows(SQLException.class, statement).getSQLState()).isEqualTo("42501");
    }
}
