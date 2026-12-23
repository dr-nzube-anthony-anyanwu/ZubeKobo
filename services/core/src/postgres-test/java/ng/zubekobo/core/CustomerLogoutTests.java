package ng.zubekobo.core;

import java.net.InetAddress;
import java.security.SecureRandom;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import static org.assertj.core.api.Assertions.assertThat;

class CustomerLogoutTests {
    private static CustomerSessions issuer(JdbcTemplate jdbc) {
        jdbc.execute("SET ROLE zk_session_issuer");
        return new CustomerSessions(jdbc, new CustomerLogin(jdbc,
                new LoginThrottle(jdbc, new SecureRandom().generateSeed(32))));
    }

    @Test
    void logoutIsLocalAndFinalEvenDuringActivity() throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            try (var admin = db.createConnection(""); var sql = admin.createStatement();
                 var connection = db.createConnection(""); var second = db.createConnection("")) {
                CustomerLoginTests.provision(db, sql);
                var control = new JdbcTemplate(new SingleConnectionDataSource(admin, true));
                var source = new SingleConnectionDataSource(connection, true);
                var jdbc = new JdbcTemplate(source);
                var password = UUID.randomUUID().toString();
                jdbc.execute("SET ROLE zk_registration_writer");
                new Registration(jdbc, new DataSourceTransactionManager(source))
                        .register(UUID.randomUUID(), "kite_01", "Blue Kite", password, true);
                UUID id = control.queryForObject("SELECT id FROM identity.customer", UUID.class);
                var sessions = issuer(jdbc);
                var concurrent = issuer(new JdbcTemplate(new SingleConnectionDataSource(second, true)));
                var peer = InetAddress.getLoopbackAddress();
                var first = sessions.login(peer, "kite_01", password).session().token();
                var other = sessions.login(peer, "kite_01", password).session().token();
                sessions.logout(null);
                sessions.logout("a".repeat(43));
                assertThat(id.equals(sessions.current(first))).isTrue();
                sessions.logout(first);
                assertThat(concurrent.current(first)).isNull();
                sessions.logout(first);
                assertThat(concurrent.renew(first)).isNull();
                assertThat(id.equals(concurrent.current(other))).isTrue();

                control.update("""
                        UPDATE identity.login_session SET issued_at=now()-interval '11 hours 50 minutes',
                          idle_until=now()+interval '2 minutes', absolute_until=now()+interval '10 minutes'
                        WHERE token_hash=?
                        """, SessionStore.digest(other));
                var cap = control.queryForObject("""
                        SELECT absolute_until FROM identity.login_session WHERE token_hash=?
                        """, java.sql.Timestamp.class, SessionStore.digest(other)).toInstant();
                assertThat(sessions.renew(other)).isEqualTo(cap);
                assertThat(sessions.renew("bad")).isNull();

                var start = new CyclicBarrier(2);
                try (var workers = Executors.newFixedThreadPool(2)) {
                    var activity = workers.submit(() -> {
                        start.await(10, TimeUnit.SECONDS);
                        return concurrent.renew(other);
                    });
                    start.await(10, TimeUnit.SECONDS);
                    sessions.logout(other);
                    var outcome = activity.get(10, TimeUnit.SECONDS);
                    assertThat(outcome == null || cap.equals(outcome)).isTrue();
                }
                assertThat(concurrent.current(other)).isNull();
                assertThat(sessions.renew(other)).isNull();
                assertThat(control.queryForObject("""
                        SELECT count(*) FROM identity.login_session WHERE revoked_at IS NOT NULL
                        """, Integer.class)).isEqualTo(2);
                for (String table : new String[]{"identity.customer", "identity.customer_credential",
                        "finance.wallet", "finance.opening_grant", "registration.audit",
                        "finance.opening_entry WHERE delta_kobo=10000000",
                        "finance.opening_entry WHERE delta_kobo=-10000000"}) {
                    assertThat(control.queryForObject("SELECT count(*) FROM " + table, Integer.class)).isOne();
                }
            }
        }
    }
}
