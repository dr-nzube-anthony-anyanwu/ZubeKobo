package ng.zubekobo.core;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;

import static org.assertj.core.api.Assertions.assertThat;

class RegistrationRestartTests {
    private record Wallet(UUID customer, UUID wallet, String reference, UUID account, long balance,
                          UUID request, UUID journal, UUID event, Instant registered) {}
    private record Snapshot(Instant started, List<Wallet> wallets) {}

    @Test
    void twoCustomersSurviveDatabaseAndJavaRestartWithoutRecredit() throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                    .cleanDisabled(true).load().migrate();
            try (var connection = db.createConnection(""); var sql = connection.createStatement()) {
                CustomerLoginTests.provision(db, sql);
            }
            UUID[] keys = {UUID.randomUUID(), UUID.randomUUID()};
            String[] passwords = {UUID.randomUUID().toString(), UUID.randomUUID().toString()};
            runJava(db, keys, passwords);
            var original = snapshot(db, keys, passwords);

            TestDatabase.restart(db);
            var recovered = snapshot(db, keys, passwords);
            assertThat(recovered.started()).isAfter(original.started());
            assertThat(recovered.wallets().equals(original.wallets())).isTrue();

            resetAndPurge(db);
            assertThat(snapshot(db, keys, passwords).wallets().equals(original.wallets())).isTrue();

            // Same requests with changed password inputs must never replace the credentials.
            runJava(db, keys, new String[]{passwords[1], passwords[0]});
            var replayed = snapshot(db, keys, passwords);
            assertThat(replayed.wallets().equals(original.wallets())).isTrue();
            try (var connection = DriverManager.getConnection(TestDatabase.currentUrl(db), db.getUsername(), db.getPassword())) {
                var jdbc = new JdbcTemplate(new SingleConnectionDataSource(connection, true));
                jdbc.execute("SET ROLE zk_session_issuer");
                var throttle = new LoginThrottle(jdbc, new java.security.SecureRandom().generateSeed(32));
                var sessions = new CustomerSessions(jdbc, new CustomerLogin(jdbc, throttle));
                for (int i = 0; i < 2; i++) {
                    var session = sessions.login(java.net.InetAddress.getLoopbackAddress(),
                            "kite_0" + (i + 1), passwords[i]).session();
                    assertThat(session != null).isTrue();
                    assertThat(original.wallets().get(i).customer().equals(sessions.current(session.token()))).isTrue();
                }
            }
        }
    }

    private static void resetAndPurge(PostgreSQLContainer db) throws Exception {
        try (var connection = DriverManager.getConnection(TestDatabase.currentUrl(db), db.getUsername(), db.getPassword())) {
            var source = new SingleConnectionDataSource(connection, true);
            var jdbc = new JdbcTemplate(source);
            var tx = new TransactionTemplate(new DataSourceTransactionManager(source));
            var sessions = new SessionStore(jdbc);
            jdbc.execute("SET ROLE zk_runtime");
            var demo = tx.execute(status -> sessions.create());
            tx.executeWithoutResult(status -> sessions.reset(demo.capability(), demo.details().csrfToken()));

            // Advance only the revoked demo fixture to expiry, leaving its replacement live.
            jdbc.execute("RESET ROLE");
            assertThat(jdbc.update("""
                    UPDATE public.demo_session SET created_at=now()-interval '30 minutes', expires_at=now()
                    WHERE revoked_at IS NOT NULL
                    """)).isOne();
            jdbc.execute("SET ROLE zk_runtime");
            assertThat(jdbc.queryForObject("SELECT public.purge_expired_sessions()", Long.class)).isOne();
            assertThat(jdbc.queryForObject("SELECT count(*) FROM public.demo_session", Long.class)).isOne();

            jdbc.execute("SET ROLE zk_identity_owner");
            jdbc.update("""
                    INSERT INTO identity.login_session(customer_id,token_hash,issued_at,idle_until,absolute_until)
                    SELECT id,sha256(uuid_send(gen_random_uuid())),now()-interval '1 hour',now(),now()
                    FROM identity.customer
                    """);
            jdbc.execute("SET ROLE zk_login_cleanup");
            assertThat(jdbc.queryForObject("SELECT identity.purge_expired_logins()", Long.class)).isEqualTo(2L);
        }
    }

    private static Snapshot snapshot(PostgreSQLContainer db, UUID[] keys, String[] passwords) throws Exception {
        try (var connection = DriverManager.getConnection(TestDatabase.currentUrl(db), db.getUsername(), db.getPassword());
             var sql = connection.createStatement()) {
            RegistrationTests.verify(sql, 2);
            var jdbc = new JdbcTemplate(new SingleConnectionDataSource(connection, true));
            var started = jdbc.queryForObject("SELECT pg_postmaster_start_time()", java.sql.Timestamp.class).toInstant();
            assertThat(jdbc.queryForObject("SELECT count(*) FROM registration.request", Integer.class)).isEqualTo(2);
            var wallets = new ArrayList<Wallet>();
            try (var rows = sql.executeQuery("""
                    SELECT p.customer_id,w.id,w.reference,w.account_id,
                           (SELECT sum(e.delta_kobo) FROM finance.opening_entry e
                            WHERE (e.ledger_id,e.account_id)=(w.ledger_id,w.account_id)),
                           a.request_id,a.journal_id,x.event_id,a.occurred_at
                    FROM identity.customer_profile p
                    JOIN finance.wallet_owner o USING(customer_id)
                    JOIN finance.wallet w ON (w.ledger_id,w.owner_id)=(o.ledger_id,o.id)
                    JOIN registration.audit a ON (a.customer_id,a.ledger_id)=(p.customer_id,w.ledger_id)
                    JOIN registration.outbox x ON x.request_id=a.request_id
                    WHERE p.username IN ('kite_01','kite_02') ORDER BY p.username
                    """)) {
                while (rows.next()) {
                    wallets.add(new Wallet(rows.getObject(1, UUID.class), rows.getObject(2, UUID.class),
                            rows.getString(3), rows.getObject(4, UUID.class), rows.getLong(5),
                            rows.getObject(6, UUID.class), rows.getObject(7, UUID.class),
                            rows.getObject(8, UUID.class), rows.getTimestamp(9).toInstant()));
                }
            }
            assertThat(wallets.size()).isEqualTo(2);
            assertThat(wallets.getFirst().reference().equals(wallets.getLast().reference())).isFalse();
            sql.execute("SET ROLE zk_credential_reader");
            var credentials = new CustomerCredentials(jdbc);
            for (int i = 0; i < 2; i++) {
                var wallet = wallets.get(i);
                assertThat(wallet.request().equals(keys[i])).isTrue();
                assertThat(wallet.balance()).isEqualTo(10_000_000L);
                assertThat(credentials.matches(wallet.customer(), passwords[i])).isTrue();
                assertThat(credentials.matches(wallet.customer(), passwords[1-i])).isFalse();
            }
            return new Snapshot(started, wallets);
        }
    }

    // A new JVM for each call. Only the pipe carries test credentials.
    private static void runJava(PostgreSQLContainer db, UUID[] keys, String[] passwords) throws Exception {
        var java = Path.of(System.getProperty("java.home"), "bin", "java");
        var child = new ProcessBuilder(java.toString(), "-Xmx192m", "-cp", System.getProperty("java.class.path"),
                RegistrationRestartTests.class.getName())
                .redirectOutput(ProcessBuilder.Redirect.DISCARD)
                .redirectError(ProcessBuilder.Redirect.DISCARD).start();
        try {
            try (var out = new DataOutputStream(child.getOutputStream())) {
                out.writeUTF(TestDatabase.currentUrl(db));
                out.writeUTF(db.getUsername());
                out.writeUTF(db.getPassword());
                for (int i = 0; i < 2; i++) {
                    out.writeUTF(keys[i].toString());
                    out.writeUTF(passwords[i]);
                }
            }
            assertThat(child.waitFor(60, TimeUnit.SECONDS)).as("Registration JVM finished").isTrue();
            assertThat(child.exitValue()).as("Registration JVM exit").isZero();
        } finally {
            if (child.isAlive()) child.destroyForcibly();
        }
    }

    public static void main(String[] args) throws Exception {
        try (var in = new DataInputStream(System.in);
             var connection = DriverManager.getConnection(in.readUTF(), in.readUTF(), in.readUTF())) {
            var source = new SingleConnectionDataSource(connection, true);
            var jdbc = new JdbcTemplate(source);
            jdbc.execute("SET ROLE zk_registration_writer");
            var registration = new Registration(jdbc, new DataSourceTransactionManager(source));
            registration.register(UUID.fromString(in.readUTF()), "kite_01", "Blue Kite", in.readUTF(), true);
            registration.register(UUID.fromString(in.readUTF()), "kite_02", "Red Kite", in.readUTF(), true);
        }
    }
}
