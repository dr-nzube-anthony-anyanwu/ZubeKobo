package ng.zubekobo.core;

import java.net.InetAddress;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class CustomerSignupTests {
    private static CustomerSignup writer(Connection connection, byte[] key) {
        var source = new SingleConnectionDataSource(connection, true);
        var jdbc = new JdbcTemplate(source);
        jdbc.execute("SET ROLE zk_registration_writer");
        jdbc.execute("SET lock_timeout='10s'");
        return new CustomerSignup(jdbc, new DataSourceTransactionManager(source), key);
    }

    @Test
    void onlyOneFifthAttemptAndDenialsDoNotExtendTheWindow() throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            try (var admin = db.createConnection(""); var sql = admin.createStatement();
                 var a = db.createConnection(""); var b = db.createConnection("");
                 var pool = Executors.newFixedThreadPool(2)) {
                CustomerLoginTests.provision(db, sql);
                sql.execute(Files.readString(Path.of("../../infra/signup-throttle-grants.sql")));
                var control = new JdbcTemplate(new SingleConnectionDataSource(admin, true));
                var key = new SecureRandom().generateSeed(32);
                var left = writer(a, key);
                var right = writer(b, key);
                var peer = InetAddress.getLoopbackAddress();
                var other = InetAddress.getByAddress(new byte[]{(byte)192,0,2,3});
                var password = UUID.randomUUID().toString();
                var request = UUID.randomUUID();
                for (int i = 0; i < 4; i++) {
                    assertThat(left.register(peer, request, "kite_01", "Blue Kite", password, true)).isZero();
                }
                RegistrationTests.verify(sql, 1);
                var start = new CyclicBarrier(2);
                var fifth = UUID.randomUUID();
                var one = pool.submit(() -> {
                    start.await(10, TimeUnit.SECONDS);
                    return left.register(peer, fifth, "kite_02", "Red Kite", password, true);
                });
                var two = pool.submit(() -> {
                    start.await(10, TimeUnit.SECONDS);
                    return right.register(peer, fifth, "kite_02", "Red Kite", password, true);
                });
                int x = one.get(30, TimeUnit.SECONDS);
                int y = two.get(30, TimeUnit.SECONDS);
                assertThat(Math.min(x,y)).isZero();
                assertThat(Math.max(x,y)).isBetween(3500, 3600);
                RegistrationTests.verify(sql, 2);
                var retry = UUID.randomUUID();
                int blocked = PasswordWork.run(() -> PasswordWork.run(() ->
                        right.register(peer, retry, "kite_03", "Green Kite", password, true)));
                assertThat(blocked).isBetween(1, Math.max(x,y));
                RegistrationTests.verify(sql, 2);
                assertThat(control.queryForObject("SELECT count(*) FROM throttle.signup_slot", Integer.class))
                        .isEqualTo(5);
                assertThat(control.queryForObject("SELECT count(*) FROM throttle.slot", Integer.class)).isZero();
                assertThat(left.register(other, request, "kite_01", "Blue Kite", password, true)).isZero();
                assertThat(control.queryForObject("SELECT count(DISTINCT tag) FROM throttle.signup_slot",
                        Integer.class)).isEqualTo(2);

                // Shorten just the oldest slot, then expire it without changing the system clock.
                sql.execute("""
                        UPDATE throttle.signup_slot SET expires_at=now()+interval '30 seconds'
                        WHERE id=(SELECT id FROM throttle.signup_slot ORDER BY expires_at LIMIT 1)
                        """);
                assertThat(left.register(peer, retry, "kite_03", "Green Kite", password, true)).isBetween(1,30);
                sql.execute("""
                        UPDATE throttle.signup_slot SET expires_at=now()
                        WHERE id=(SELECT id FROM throttle.signup_slot ORDER BY expires_at LIMIT 1)
                        """);
                assertThat(right.register(peer, retry, "kite_03", "Green Kite", password, true)).isZero();
                assertThat(left.register(peer, retry, "kite_03", "Green Kite", password, true)).isPositive();
                RegistrationTests.verify(sql, 3);
                assertThat(control.queryForObject("SELECT count(*) FROM throttle.signup_slot", Integer.class))
                        .isEqualTo(6);

                for (String role : new String[]{"zk_registration_writer", "zk_login_limiter", "zk_runtime"}) {
                    sql.execute("SET ROLE " + role);
                    for (String query : new String[]{"SELECT * FROM throttle.signup_slot",
                            "DELETE FROM throttle.signup_slot"}) {
                        assertThat(assertThrows(SQLException.class, () -> sql.execute(query)).getSQLState())
                                .isEqualTo("42501");
                    }
                }
                try (var denied = a.createStatement()) {
                    denied.execute("SET ROLE zk_runtime");
                    assertThrows(org.springframework.dao.DataAccessException.class, () ->
                            left.register(other, UUID.randomUUID(), "kite_04", "Gold Kite", password, true));
                }
                sql.execute("RESET ROLE");
                RegistrationTests.verify(sql, 3);
            }
        }
    }
}
