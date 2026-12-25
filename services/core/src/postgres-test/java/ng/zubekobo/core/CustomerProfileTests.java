package ng.zubekobo.core;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.postgresql.PostgreSQLContainer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class CustomerProfileTests {
    private Flyway identity(PostgreSQLContainer db, String target) {
        return Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                .initSql("SET ROLE zk_identity_owner").defaultSchema("identity").createSchemas(false)
                .locations("classpath:db/identity").target(target).cleanDisabled(true).load();
    }

    @Test
    void normalizedNamesCollideAtomicallyAfterPopulatedUpgrade() throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            try (var owner = db.createConnection(""); var sql = owner.createStatement()) {
                sql.execute(Files.readString(Path.of("../../infra/identity-roles.sql")));
                assertThat(identity(db, "1").migrate().migrationsExecuted).isOne();
                sql.execute("SET ROLE zk_identity_owner");
                sql.execute("INSERT INTO identity.customer(id) VALUES(gen_random_uuid())");
                sql.execute("""
                        INSERT INTO identity.login_session(customer_id,token_hash,issued_at,idle_until,absolute_until)
                        SELECT id,sha256(uuid_send(gen_random_uuid())),now(),now()+interval '30 minutes',
                               now()+interval '12 hours' FROM identity.customer
                        """);
                var latest = identity(db, "latest");
                assertThat(latest.migrate().migrationsExecuted).isEqualTo(6); // V2–V7
                latest.validate();
                assertThat(latest.migrate().migrationsExecuted).isZero();

                var start = new CyclicBarrier(2);
                try (var pool = Executors.newFixedThreadPool(2)) {
                    var first = pool.submit(() -> attempt(db, start, "  Sky_42\t", "Blue Kite"));
                    var second = pool.submit(() -> attempt(db, start, "sKY_42", "Red Kite"));
                    assertThat(java.util.List.of(first.get(20, TimeUnit.SECONDS), second.get(20, TimeUnit.SECONDS)))
                            .containsExactlyInAnyOrder("created", "23505");
                }

                for (String invalid : new String[]{"ab", "a".repeat(33), "sky 42", "sk\u0443_42", "  "}) {
                    assertThat(assertThrows(SQLException.class, () -> create(owner, invalid, "Blue Kite"))
                            .getSQLState()).isEqualTo("23514");
                }
                for (String invalid : new String[]{"  ", "Sky\nKite", "a".repeat(61)}) {
                    assertThat(assertThrows(SQLException.class, () -> create(owner, "valid", invalid))
                            .getSQLState()).isEqualTo("23514");
                }
                owner.setAutoCommit(false);
                create(owner, "rollback_test", "Amber Kite");
                owner.rollback();
                owner.setAutoCommit(true);
                try (var rows = sql.executeQuery("""
                        SELECT count(*), count(p.customer_id), count(l.id),
                               count(*) FILTER (WHERE p.username='sky_42'
                                 AND p.display_name IN ('Blue Kite','Red Kite') AND l.id IS NULL)
                        FROM identity.customer c
                        LEFT JOIN identity.customer_profile p ON p.customer_id=c.id
                        LEFT JOIN identity.login_session l ON l.customer_id=c.id
                        """)) {
                    assertThat(rows.next()).isTrue();
                    assertThat(rows.getInt(1)).isEqualTo(2); // legacy customer plus one race winner
                    for (int i = 2; i <= 4; i++) assertThat(rows.getInt(i)).isOne();
                }
                for (String role : new String[]{"zk_runtime", "zk_login_cleanup"}) {
                    sql.execute("SET ROLE " + role);
                    assertThat(assertThrows(SQLException.class, () -> create(owner, "blocked", "Blue Kite"))
                            .getSQLState()).isEqualTo("42501");
                    assertThat(assertThrows(SQLException.class,
                            () -> sql.execute("SELECT * FROM identity.customer_profile")).getSQLState())
                            .isEqualTo("42501");
                }
            }
        }
    }

    private String attempt(PostgreSQLContainer db, CyclicBarrier start, String username, String display)
            throws Exception {
        try (var connection = db.createConnection(""); var sql = connection.createStatement()) {
            sql.execute("SET ROLE zk_identity_owner");
            start.await(10, TimeUnit.SECONDS);
            create(connection, username, display);
            return "created";
        } catch (SQLException failure) {
            return failure.getSQLState();
        }
    }

    private void create(Connection connection, String username, String display) throws SQLException {
        try (var query = connection.prepareStatement("SELECT identity.create_profile(?,?,?)")) {
            query.setQueryTimeout(10);
            query.setObject(1, UUID.randomUUID());
            query.setString(2, username);
            query.setString(3, display);
            query.execute();
        }
    }
}
