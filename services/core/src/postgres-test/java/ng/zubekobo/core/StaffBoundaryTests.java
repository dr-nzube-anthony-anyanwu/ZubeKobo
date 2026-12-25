package ng.zubekobo.core;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class StaffBoundaryTests {
    @Test
    void customerCleanupAndDemoResetPreserveStaffAndDeniedAccessEvidence() throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                    .cleanDisabled(true).load().migrate();
            try (var connection = db.createConnection(""); var sql = connection.createStatement();
                 var core = new ProviderRecoveryTests.Core(db)) {
                for (String schema : new String[]{"identity", "staff"}) {
                    sql.execute(Files.readString(Path.of("../../infra/" + schema + "-roles.sql")));
                    boolean staff = schema.equals("staff");
                    if (staff) {
                        sql.execute(Files.readString(Path.of("../../infra/staff-session-role.sql")));
                        sql.execute(Files.readString(Path.of("../../infra/staff-auth-role.sql")));
                    }
                    var migrations = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                            .initSql("SET ROLE zk_" + schema + "_owner").defaultSchema(schema)
                            .createSchemas(false).locations("classpath:db/" + schema).cleanDisabled(true).load();
                    assertThat(migrations.migrate().migrationsExecuted).isEqualTo(staff ? 4 : 7); // staff V1–V4, identity V1–V7
                    migrations.validate();
                    assertThat(migrations.migrate().migrationsExecuted).isZero();
                }

                sql.execute("SET ROLE zk_identity_owner");
                sql.execute("SELECT identity.create_profile(gen_random_uuid(),'sky_42','Blue Kite')");
                sql.execute("""
                        INSERT INTO identity.login_session(customer_id,token_hash,issued_at,idle_until,absolute_until)
                        SELECT id,sha256(uuid_send(gen_random_uuid())),now()-interval '1 hour',now(),now()
                        FROM identity.customer
                        """);
                sql.execute("SET ROLE zk_staff_owner");
                count(sql, "SELECT count(*) FROM staff.principal", 0);
                var actor = UUID.randomUUID();
                sql.execute("INSERT INTO staff.principal(id) VALUES ('" + actor + "')");
                denied(sql, "SELECT * FROM identity.customer");
                var append = "SELECT staff.record_mfa_denial('" + actor + "',gen_random_uuid())";
                for (String role : new String[]{"zk_runtime", "zk_identity_owner", "zk_login_cleanup"}) {
                    sql.execute("SET ROLE " + role);
                    denied(sql, "SELECT * FROM staff.principal");
                    denied(sql, "SELECT staff.current_actor(NULL::bytea)");
                    denied(sql, "INSERT INTO staff.principal(id) VALUES(gen_random_uuid())");
                    denied(sql, "SELECT * FROM staff.access_audit");
                    denied(sql, "DELETE FROM staff.access_audit");
                    denied(sql, append);
                }
                sql.execute("SET ROLE zk_staff_audit_writer");
                sql.execute(append);
                denied(sql, "SELECT * FROM staff.access_audit");
                denied(sql, "INSERT INTO staff.access_audit DEFAULT VALUES");
                denied(sql, "UPDATE staff.access_audit SET reason='OTHER'");
                denied(sql, "DELETE FROM staff.access_audit");
                denied(sql, "TRUNCATE staff.access_audit");
                denied(sql, "UPDATE staff.principal SET status='REVOKED'");
                denied(sql, "SELECT * FROM identity.customer");
                denied(sql, "SELECT * FROM public.account");
                sql.execute("SET ROLE zk_login_cleanup");
                count(sql, "SELECT identity.purge_expired_logins()", 1);

                var tx = new TransactionTemplate(core.manager);
                var demo = tx.execute(status -> core.sessions.create());
                tx.executeWithoutResult(status -> core.sessions.reset(demo.capability(), demo.details().csrfToken()));
                sql.execute("SET ROLE zk_runtime");
                count(sql, "SELECT count(*) FROM public.demo_session WHERE revoked_at IS NOT NULL", 1);
                sql.execute("SET ROLE zk_staff_owner");
                count(sql, """
                        SELECT count(*) FROM staff.access_audit a JOIN staff.principal p ON p.id=a.actor_id
                        WHERE p.status='PENDING' AND a.operation='READ' AND a.permission='OVERVIEW_READ'
                          AND a.target='COMMAND_OVERVIEW' AND a.outcome='DENIED' AND a.reason='MFA_REQUIRED'
                        """, 1);
            }
        }
    }

    private static void denied(Statement sql, String query) {
        assertThat(assertThrows(SQLException.class, () -> sql.execute(query)).getSQLState()).isEqualTo("42501");
    }

    private static void count(Statement sql, String query, int expected) throws SQLException {
        try (var rows = sql.executeQuery(query)) {
            assertThat(rows.next()).isTrue();
            assertThat(rows.getInt(1)).isEqualTo(expected);
        }
    }
}
