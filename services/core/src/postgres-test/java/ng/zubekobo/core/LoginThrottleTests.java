package ng.zubekobo.core;

import java.net.InetAddress;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.sql.SQLException;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.testcontainers.postgresql.PostgreSQLContainer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class LoginThrottleTests {
    private static InetAddress client(int id) throws Exception {
        return InetAddress.getByAddress(new byte[]{(byte) 192, 0, 2, (byte) id});
    }

    private static LoginThrottle limiter(java.sql.Connection connection, byte[] key) {
        var sql = new JdbcTemplate(new SingleConnectionDataSource(connection, true));
        sql.execute("SET ROLE zk_login_limiter");
        sql.execute("SET lock_timeout='10s'");
        return new LoginThrottle(sql, key);
    }

    @Test
    void sharedBudgetsStopConcurrentWorkAndExpireWithoutExtendingOnDenial() throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            try (var admin = db.createConnection(""); var sql = admin.createStatement();
                 var a = db.createConnection(""); var b = db.createConnection("");
                 var pool = Executors.newFixedThreadPool(2)) {
                sql.execute(Files.readString(Path.of("../../infra/throttle-roles.sql")));
                var migrations = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                        .initSql("SET ROLE zk_throttle_owner").defaultSchema("throttle").createSchemas(false)
                        .locations("classpath:db/throttle").cleanDisabled(true).load();
                assertThat(migrations.migrate().migrationsExecuted).isEqualTo(2);
                migrations.validate();
                assertThat(migrations.migrate().migrationsExecuted).isZero();

                byte[] key = new SecureRandom().generateSeed(32);
                var left = limiter(a, key);
                var right = limiter(b, key);
                var work = new AtomicInteger();
                var start = new CyclicBarrier(2);
                for (int i = 0; i < 9; i++) {
                    assertThat(left.check(client(1), "kite", name -> true).verified()).isTrue();
                }
                var one = pool.submit(() -> {
                    start.await(10, TimeUnit.SECONDS);
                    return left.check(client(1), "blue", name -> { work.incrementAndGet(); return true; });
                });
                var two = pool.submit(() -> {
                    start.await(10, TimeUnit.SECONDS);
                    return right.check(client(1), "red", name -> { work.incrementAndGet(); return true; });
                });
                var first = one.get(20, TimeUnit.SECONDS);
                var second = two.get(20, TimeUnit.SECONDS);
                assertThat(first.verified()).isNotEqualTo(second.verified());
                assertThat(first.retryAfterSeconds() + second.retryAfterSeconds()).isBetween(1, 600);
                assertThat(work.get()).isOne();

                for (int i = 0; i < 4; i++) {
                    var denied = left.check(client(2), " Kite_01 ", name -> {
                        assertThat(name).isEqualTo("kite_01");
                        return false;
                    });
                    assertThat(denied.verified()).isFalse();
                    assertThat(denied.retryAfterSeconds()).isZero();
                }
                var three = pool.submit(() -> {
                    start.await(10, TimeUnit.SECONDS);
                    return left.check(client(3), "KITE_01", name -> { work.incrementAndGet(); return false; });
                });
                var four = pool.submit(() -> {
                    start.await(10, TimeUnit.SECONDS);
                    return right.check(client(4), "kite_01", name -> { work.incrementAndGet(); return false; });
                });
                int x = three.get(20, TimeUnit.SECONDS).retryAfterSeconds();
                int y = four.get(20, TimeUnit.SECONDS).retryAfterSeconds();
                assertThat(Math.min(x,y)).isZero();
                assertThat(Math.max(x,y)).isBetween(1, 600);
                assertThat(work.get()).isEqualTo(2);
                var blocked = right.check(client(5), "\tkIte_01", name -> { throw new AssertionError(); });
                assertThat(blocked.verified()).isFalse();
                assertThat(blocked.retryAfterSeconds()).isBetween(1, Math.max(x,y));
                assertThat(left.check(client(5), "other", name -> true).verified()).isTrue();

                // Change only synthetic expiry times, never the server clock.
                sql.execute("SET ROLE zk_throttle_owner");
                assertThat(sql.executeUpdate("UPDATE throttle.slot SET expires_at=now() WHERE scope='ACCOUNT'"))
                        .isEqualTo(5);
                assertThat(sql.executeUpdate("UPDATE throttle.slot SET expires_at=now() WHERE scope='CLIENT'"))
                        .isEqualTo(18);
                assertThat(left.check(client(1), "kite_01", name -> true).verified()).isTrue();
                try (var rows = sql.executeQuery("SELECT count(*) FROM throttle.slot")) {
                    rows.next();
                    assertThat(rows.getInt(1)).isOne();
                }
                // Failed verifier calls retain reservations. A fifth in-flight attempt
                // blocks another connection before expensive work, then releases on success.
                for (int i = 0; i < 4; i++) {
                    assertThrows(IllegalStateException.class, () -> left.check(client(6), "green",
                            name -> { throw new IllegalStateException("synthetic interruption"); }));
                }
                var peer = client(7);
                assertThat(left.check(client(6), "GREEN", name -> {
                    var concurrent = right.check(peer, "green", other -> { throw new AssertionError(); });
                    assertThat(concurrent.retryAfterSeconds()).isBetween(1, 600);
                    return true;
                }).verified()).isTrue();
                assertThat(right.check(peer, "green", name -> true).verified()).isTrue();

                sql.execute("""
                        INSERT INTO throttle.slot(scope,tag,expires_at)
                        SELECT 'CLIENT',sha256(uuid_send(gen_random_uuid())),now() FROM generate_series(1,101)
                        """);
                sql.execute("SET ROLE zk_login_limiter");
                for (int batch : new int[]{100, 1, 0}) {
                    try (var rows = sql.executeQuery("SELECT throttle.purge_expired()")) {
                        rows.next();
                        assertThat(rows.getInt(1)).isEqualTo(batch);
                    }
                }
                // The verifier must never run when the limiter cannot reserve a slot.
                try (var denied = a.createStatement()) {
                    denied.execute("SET ROLE zk_runtime");
                    assertThrows(org.springframework.dao.DataAccessException.class,
                            () -> left.check(peer, "other", name -> { throw new AssertionError(); }));
                }
                for (String role : new String[]{"zk_runtime", "zk_login_limiter"}) {
                    sql.execute("SET ROLE " + role);
                    for (String query : new String[]{"SELECT * FROM throttle.slot", "DELETE FROM throttle.slot"}) {
                        assertThat(assertThrows(SQLException.class, () -> sql.execute(query)).getSQLState())
                                .isEqualTo("42501");
                    }
                }
            }
        }
    }
}
