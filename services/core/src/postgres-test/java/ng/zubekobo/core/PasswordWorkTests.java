package ng.zubekobo.core;

import java.net.InetAddress;
import java.security.SecureRandom;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class PasswordWorkTests {
    @Test
    void twoWorkersRejectExtraWorkAndRestoreBothSlotsAfterFailure() throws Exception {
        var entered = new CountDownLatch(2);
        var release = new CountDownLatch(1);
        var calls = new AtomicInteger();
        try (var pool = Executors.newFixedThreadPool(2)) {
            Runnable hold = () -> PasswordWork.run(() -> {
                entered.countDown();
                try {
                    assertThat(release.await(15, TimeUnit.SECONDS)).isTrue();
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    throw new AssertionError(e);
                }
                return true;
            });
            var first = pool.submit(hold);
            var second = pool.submit(hold);
            try {
                assertThat(entered.await(5, TimeUnit.SECONDS)).isTrue();
                assertThrows(PasswordWork.Busy.class, () -> PasswordWork.run(calls::incrementAndGet));
                assertThat(calls.get()).isZero();
            } finally {
                release.countDown();
            }
            first.get(5, TimeUnit.SECONDS);
            second.get(5, TimeUnit.SECONDS);
        }
        assertThrows(IllegalArgumentException.class, () -> PasswordWork.run(() -> {
            throw new IllegalArgumentException("synthetic failure");
        }));
        assertThat(PasswordWork.run(() -> PasswordWork.run(calls::incrementAndGet))).isOne();
    }

    @Test
    void signupRealAndDummyLoginShareCapacityWithoutBypassingThrottle() throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            try (var connection = db.createConnection(""); var sql = connection.createStatement()) {
                CustomerLoginTests.provision(db, sql);
                var source = new SingleConnectionDataSource(connection, true);
                var jdbc = new JdbcTemplate(source);
                var registration = new Registration(jdbc, new DataSourceTransactionManager(source));
                var password = UUID.randomUUID().toString();
                var retry = UUID.randomUUID();
                var peer = InetAddress.getLoopbackAddress();
                var comparisons = new AtomicInteger();
                var login = new CustomerLogin(jdbc, new LoginThrottle(jdbc, new SecureRandom().generateSeed(32)),
                        comparisons::incrementAndGet);
                jdbc.execute("SET ROLE zk_registration_writer");
                registration.register(UUID.randomUUID(), "kite_01", "Blue Kite", password, true);
                // Hold both slots deterministically without relying on Argon2 timing.
                PasswordWork.run(() -> PasswordWork.run(() -> {
                    assertThrows(PasswordWork.Busy.class, () ->
                            registration.register(retry, "kite_02", "Red Kite", password, true));
                    jdbc.execute("SET ROLE zk_customer_verifier");
                    assertThrows(PasswordWork.Busy.class, () -> login.verify(peer, "kite_01", password));
                    for (int i = 0; i < 5; i++) {
                        assertThrows(PasswordWork.Busy.class, () -> login.verify(peer, "unknown", password));
                    }
                    assertThat(login.verify(peer, "unknown", password).retryAfterSeconds()).isPositive();
                    assertThat(comparisons.get()).isZero();
                    return true;
                }));
                jdbc.execute("RESET ROLE");
                RegistrationTests.verify(sql, 1);
                jdbc.execute("SET ROLE zk_registration_writer");
                registration.register(retry, "kite_02", "Red Kite", password, true);
                registration.register(retry, "kite_02", "Red Kite", password, true);
                jdbc.execute("RESET ROLE");
                RegistrationTests.verify(sql, 2);
                jdbc.execute("SET ROLE zk_customer_verifier");
                assertThat(login.verify(peer, "kite_01", password).customerId()).isNotNull();
                assertThat(comparisons.get()).isOne();
            }
        }
    }
}
