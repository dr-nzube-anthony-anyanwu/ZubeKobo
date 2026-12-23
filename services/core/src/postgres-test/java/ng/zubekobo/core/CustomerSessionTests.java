package ng.zubekobo.core;

import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import static org.assertj.core.api.Assertions.assertThat;

class CustomerSessionTests {
    @Test
    void freshSessionsRejectStaleVerificationAndExpireWithoutCleanup() throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            try (var admin = db.createConnection(""); var sql = admin.createStatement();
                 var connection = db.createConnection("")) {
                CustomerLoginTests.provision(db, sql);
                var control = new JdbcTemplate(new SingleConnectionDataSource(admin, true));
                var source = new SingleConnectionDataSource(connection, true);
                var jdbc = new JdbcTemplate(source);
                var password = UUID.randomUUID().toString();
                var replacement = UUID.randomUUID().toString();
                jdbc.execute("SET ROLE zk_registration_writer");
                new Registration(jdbc, new DataSourceTransactionManager(source))
                        .register(UUID.randomUUID(), "kite_01", "Blue Kite", password, true);
                UUID id = control.queryForObject("SELECT id FROM identity.customer", UUID.class);
                jdbc.execute("SET ROLE zk_session_issuer");
                var throttle = new LoginThrottle(jdbc, new SecureRandom().generateSeed(32));
                var peer = InetAddress.getLoopbackAddress();
                var sessions = new CustomerSessions(jdbc, new CustomerLogin(jdbc, throttle));
                assertThat(sessions.login(peer, "kite_01", replacement).session()).isNull();

                // The callback commits a change on an independent connection after Argon2 verification.
                var disable = new CustomerLogin(jdbc, throttle, () ->
                        control.update("UPDATE identity.customer SET login_enabled=false WHERE id=?", id));
                assertThat(new CustomerSessions(jdbc, disable).login(peer, "kite_01", password).session()).isNull();
                control.update("UPDATE identity.customer SET login_enabled=true WHERE id=?", id);
                var hash = CustomerPassword.hash(replacement);
                var change = new CustomerLogin(jdbc, throttle, () ->
                        control.update("UPDATE identity.customer_credential SET password_hash=? WHERE customer_id=?",
                                hash.encoded(), id));
                assertThat(new CustomerSessions(jdbc, change).login(peer, "kite_01", password).session()).isNull();
                assertThat(sessions.login(peer, "kite_01", password).session()).isNull();
                assertThat(control.queryForObject("SELECT count(*) FROM identity.login_session", Long.class)).isZero();

                var first = sessions.login(peer, "KITE_01", replacement).session();
                var other = sessions.login(peer, "kite_01", replacement).session();
                assertThat(first != null && other != null).isTrue();
                assertThat(first.token().equals(other.token())).isFalse();
                assertThat(first.toString().contains(first.token())).isFalse();
                assertThat(Base64.getUrlDecoder().decode(first.token()).length).isEqualTo(32);
                byte[] digest = MessageDigest.getInstance("SHA-256")
                        .digest(first.token().getBytes(StandardCharsets.US_ASCII));
                assertThat(control.queryForObject("""
                        SELECT count(*) FROM identity.login_session WHERE customer_id=? AND token_hash=?
                          AND idle_until-issued_at=interval '30 minutes'
                          AND absolute_until-issued_at=interval '12 hours'
                        """, Integer.class, id, digest)).isOne();
                assertThat(id.equals(sessions.current(first.token()))).isTrue();
                assertThat(sessions.current("bad")).isNull();
                assertThat(sessions.current(null)).isNull();
                control.update("""
                        UPDATE identity.login_session SET issued_at=now()-interval '30 minutes',
                            idle_until=now(),absolute_until=now()+interval '11 hours' WHERE token_hash=?
                        """, digest);
                assertThat(sessions.current(first.token())).isNull();
                assertThat(sessions.renew(first.token())).isNull();
                assertThat(id.equals(sessions.current(other.token()))).isTrue();
                control.update("""
                        UPDATE identity.login_session SET issued_at=now()-interval '12 hours',
                            idle_until=now(),absolute_until=now() WHERE token_hash<>?
                        """, digest);
                assertThat(sessions.current(other.token())).isNull();
                assertThat(sessions.renew(other.token())).isNull();

                var active = sessions.login(peer, "kite_01", replacement).session();
                control.update("UPDATE identity.customer SET login_enabled=false WHERE id=?", id);
                control.update("UPDATE identity.customer SET login_enabled=true WHERE id=?", id);
                assertThat(sessions.current(active.token())).isNull();
                assertThat(sessions.renew(active.token())).isNull();
                var renewed = sessions.login(peer, "kite_01", replacement).session();
                control.update("UPDATE identity.customer_credential SET password_hash=? WHERE customer_id=?",
                        CustomerPassword.hash(password).encoded(), id);
                assertThat(sessions.current(renewed.token())).isNull();
                assertThat(sessions.renew(renewed.token())).isNull();
                var limitedPeer = InetAddress.getByAddress(new byte[]{(byte)192,0,2,1});
                for (int i=0; i<5; i++) {
                    assertThat(sessions.login(limitedPeer, "kite_01", replacement).session()).isNull();
                }
                var limited = sessions.login(limitedPeer, "kite_01", password);
                assertThat(limited.retryAfterSeconds()).isPositive();
                assertThat(limited.session()).isNull();
                assertThat(control.queryForObject("SELECT count(*) FROM identity.login_session", Long.class)).isEqualTo(4);
            }
        }
    }
}
