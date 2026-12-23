package ng.zubekobo.core;

import java.net.InetAddress;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.sql.SQLException;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class CustomerLoginTests {
    static void provision(org.testcontainers.postgresql.PostgreSQLContainer db, java.sql.Statement sql) throws Exception {
        RegistrationTests.provision(db, sql);
        sql.execute(Files.readString(Path.of("../../infra/throttle-roles.sql")));
        var limits = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                .initSql("SET ROLE zk_throttle_owner").defaultSchema("throttle").createSchemas(false)
                .locations("classpath:db/throttle").cleanDisabled(true).load();
        assertThat(limits.migrate().migrationsExecuted).isEqualTo(2);
        sql.execute(Files.readString(Path.of("../../infra/login-verifier-role.sql")));
        sql.execute(Files.readString(Path.of("../../infra/session-issuer-role.sql")));
        sql.execute(Files.readString(Path.of("../../infra/session-activity-grants.sql")));
    }

    @Test
    void oneComparisonForValidAttemptsAndNoneWhenLimited() throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            try (var connection = db.createConnection(""); var sql = connection.createStatement()) {
                provision(db, sql);
                var source = new SingleConnectionDataSource(connection, true);
                var jdbc = new JdbcTemplate(source);
                var registration = new Registration(jdbc, new DataSourceTransactionManager(source));
                var password = UUID.randomUUID().toString();
                var wrong = UUID.randomUUID().toString();
                sql.execute("SET ROLE zk_registration_writer");
                registration.register(UUID.randomUUID(), "kite_01", "Blue Kite", password, true);
                registration.register(UUID.randomUUID(), "kite_02", "Red Kite", password, true);
                sql.execute("SET ROLE zk_identity_owner");
                var customer = jdbc.queryForObject("""
                        SELECT customer_id FROM identity.customer_profile WHERE username='kite_01'
                        """, UUID.class);
                jdbc.update("""
                        UPDATE identity.customer SET login_enabled=false WHERE id IN
                        (SELECT customer_id FROM identity.customer_profile WHERE username='kite_02')
                        """);
                jdbc.execute("SELECT identity.create_profile(gen_random_uuid(),'kite_03','Amber Kite')");

                var peer = InetAddress.getLoopbackAddress();
                var checks = new AtomicInteger();
                var throttle = new LoginThrottle(jdbc, new SecureRandom().generateSeed(32));
                var login = new CustomerLogin(jdbc, throttle, checks::incrementAndGet);
                sql.execute("SET ROLE zk_customer_verifier");
                var success = login.verify(peer, "  KiTe_01\t", password);
                assertThat(customer.equals(success.customerId())).isTrue();
                assertThat(success.retryAfterSeconds()).isZero();
                assertThat(checks.get()).isOne();
                var rejected = login.verify(peer, "kite_01", wrong);
                assertThat(rejected.customerId()).isNull();
                assertThat(rejected.retryAfterSeconds()).isZero();
                assertThat(checks.get()).isEqualTo(2);
                for (String name : new String[]{"unknown", "kite_02", "kite_03"}) {
                    int before = checks.get();
                    assertThat(login.verify(peer, name, password)).isEqualTo(rejected);
                    assertThat(checks.get()).isEqualTo(before + 1);
                }
                for (int i = 0; i < 4; i++) {
                    assertThat(login.verify(peer, "KITE_01", wrong)).isEqualTo(rejected);
                }
                assertThat(checks.get()).isEqualTo(9);
                var blocked = login.verify(peer, "kite_01", password);
                assertThat(blocked.customerId()).isNull();
                assertThat(blocked.retryAfterSeconds()).isBetween(1,600);
                assertThat(checks.get()).isEqualTo(9);
                for (String query : new String[]{"SELECT * FROM identity.customer_profile",
                        "SELECT * FROM identity.customer_credential", "SELECT * FROM staff.principal",
                        "INSERT INTO identity.login_session DEFAULT VALUES"}) {
                    assertThat(assertThrows(SQLException.class, () -> sql.execute(query)).getSQLState())
                            .isEqualTo("42501");
                }
                sql.execute("SET ROLE zk_runtime");
                assertThat(assertThrows(SQLException.class,
                        () -> sql.execute("SELECT * FROM identity.login_credential('kite_01')")).getSQLState())
                        .isEqualTo("42501");
                sql.execute("RESET ROLE");
                assertThat(jdbc.queryForObject("SELECT count(*) FROM identity.login_session", Long.class)).isZero();
            }
        }
    }
}
