package ng.zubekobo.core;

import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Phase H, step 1 on a disposable database: provision the previous release (finance V4, payments V4),
 * register real customers and a saved recipient, then upgrade. Every wallet gets exactly one permanent
 * ten-digit number and nothing else changes. Then concurrency, forced collisions and exhaustion.
 */
@Testcontainers
class AccountNumberTests {
    @Container static final PostgreSQLContainer db = TestDatabase.create();
    static final Path INFRA = Path.of("../../infra");
    static final String PASSWORD = "harbour violet cinnamon 2091";

    static Connection admin() throws SQLException {
        return DriverManager.getConnection(db.getJdbcUrl(), db.getUsername(), db.getPassword());
    }

    static long number(String query) throws SQLException {
        try (var c = admin(); var rows = c.createStatement().executeQuery(query)) {
            rows.next();
            return rows.getLong(1);
        }
    }

    static String text(String query) throws SQLException {
        try (var c = admin(); var rows = c.createStatement().executeQuery(query)) {
            rows.next();
            return rows.getString(1);
        }
    }

    static void exec(String... statements) throws SQLException {
        try (var c = admin(); var sql = c.createStatement()) {
            for (String s : statements) sql.execute(s);
        }
    }

    /** Registration exactly as the service runs it, as the registration role. */
    static final class Writer implements AutoCloseable {
        final SingleConnectionDataSource source;
        final Registration service;

        Writer() throws SQLException {
            source = new SingleConnectionDataSource(admin(), true);
            var jdbc = new JdbcTemplate(source);
            jdbc.execute("SET ROLE zk_registration_writer");
            jdbc.execute("SET lock_timeout='10s'");
            service = new Registration(jdbc, new DataSourceTransactionManager(source));
        }

        void register(String username) { register(UUID.randomUUID(), username); }

        // The service hashes at most two passwords at once and answers busy otherwise, which clients
        // retry. The database transactions still overlap.
        void register(UUID request, String username) {
            for (int attempt = 0; ; attempt++) {
                try {
                    service.register(request, username, "Customer " + username, PASSWORD, true);
                    return;
                } catch (PasswordWork.Busy busy) {
                    if (attempt > 200) throw busy;
                    try { Thread.sleep(25); } catch (InterruptedException e) { throw new IllegalStateException(e); }
                }
            }
        }

        public void close() { source.destroy(); }
    }

    // Everything the upgrade must leave exactly as it was.
    static String fingerprint() throws SQLException {
        return text("""
                SELECT concat_ws('|',
                  (SELECT count(*) FROM identity.customer_profile),
                  (SELECT count(*) FROM finance.wallet),
                  (SELECT md5(string_agg(reference || ':' || account_id, ',' ORDER BY reference)) FROM finance.wallet),
                  (SELECT count(*) || ':' || sum(delta_kobo) FROM finance.opening_entry),
                  (SELECT count(*) FROM finance.opening_grant),
                  (SELECT count(*) || ':' || md5(string_agg(target_account || nickname, ',' ORDER BY id)) FROM payments.beneficiary),
                  (SELECT count(*) FROM verify.customer_tier))
                """);
    }

    static void checkEveryWalletNumberedOnce() throws SQLException {
        assertThat(number("SELECT count(*) FROM finance.account_number"))
                .isEqualTo(number("SELECT count(*) FROM finance.wallet"));
        assertThat(number("""
                SELECT count(*) FROM finance.wallet w LEFT JOIN finance.account_number n
                  ON (n.ledger_id, n.account_id) = (w.ledger_id, w.account_id) WHERE n.number IS NULL
                """)).as("wallets without a number").isZero();
        assertThat(number("SELECT count(*) FROM finance.account_number WHERE number !~ '^[0-9]{10}$'")).isZero();
        assertThat(number("SELECT count(*) - count(DISTINCT number) FROM finance.account_number")).isZero();
        assertThat(number("SELECT count(*) FROM finance.account_number n LEFT JOIN finance.wallet w "
                + "ON (n.ledger_id, n.account_id) = (w.ledger_id, w.account_id) WHERE w.id IS NULL")).as("orphans").isZero();
    }

    @Test
    void upgradeNumbersEveryWalletOnceAndChangesNothingElse() throws Exception {
        TestDatabase.provisionRuntime(db);
        var before = RegisteredProvisioning.apply(db.getJdbcUrl(), db.getUsername(), db.getPassword(), INFRA,
                Map.of("finance", "4", "payments", "4"));
        assertThat(before.migrationsApplied()).isEqualTo(33); // everything except finance V5 and payments V5-V6 (verify V5 and identity V7 included)
        assertThat(number("SELECT count(*) FROM pg_class WHERE oid = to_regclass('finance.account_number')")).isZero();

        try (var writer = new Writer()) {
            for (int i = 0; i < 6; i++) writer.register("before_" + i);
        }
        // A saved recipient made before the upgrade (customer 0 saved customer 1).
        exec("""
                INSERT INTO payments.beneficiary(customer_id, request_key, ledger_id, target_account, nickname)
                SELECT a.customer_id, gen_random_uuid(), w.ledger_id, w.account_id, 'Old friend'
                FROM identity.customer_profile a, identity.customer_profile b
                JOIN finance.wallet_owner o ON o.customer_id = b.customer_id
                JOIN finance.wallet w ON (w.ledger_id, w.owner_id) = (o.ledger_id, o.id)
                WHERE a.username = 'before_0' AND b.username = 'before_1'
                """);
        String fingerprint = fingerprint();

        var upgrade = RegisteredProvisioning.apply(db.getJdbcUrl(), db.getUsername(), db.getPassword(), INFRA);
        assertThat(upgrade.migrationsApplied()).as("finance V5 and payments V5-V6").isEqualTo(3);
        assertThat(fingerprint()).as("balances, references, grants, recipients and tiers unchanged").isEqualTo(fingerprint);
        checkEveryWalletNumberedOnce();
        assertThat(number("SELECT finance.backfill_account_numbers(500)")).as("a second run numbers nothing").isZero();
        assertThat(number("""
                SELECT count(*) FROM payments.beneficiary b JOIN finance.account_number n
                  ON (n.ledger_id, n.account_id) = (b.ledger_id, b.target_account)
                """)).as("the old saved recipient leads to a numbered wallet").isEqualTo(1);
        // Provisioning again is a no-op.
        assertThat(RegisteredProvisioning.apply(db.getJdbcUrl(), db.getUsername(), db.getPassword(), INFRA)
                .migrationsApplied()).isZero();

        // A new customer is numbered inside the registration transaction.
        try (var writer = new Writer()) {
            writer.register("after_upgrade");
        }
        checkEveryWalletNumberedOnce();
        String first = text("""
                SELECT n.number FROM identity.customer_profile p JOIN finance.wallet_owner o ON o.customer_id = p.customer_id
                JOIN finance.wallet w ON (w.ledger_id, w.owner_id) = (o.ledger_id, o.id)
                JOIN finance.account_number n ON (n.ledger_id, n.account_id) = (w.ledger_id, w.account_id)
                WHERE p.username = 'after_upgrade'
                """);
        assertThat(first).matches("[0-9]{10}");

        // Permanent: no update, delete or truncate, even for a superuser.
        assertThatThrownBy(() -> exec("UPDATE finance.account_number SET number = '1234567890'"))
                .hasMessageContaining("permanent");
        assertThatThrownBy(() -> exec("DELETE FROM finance.account_number")).hasMessageContaining("permanent");
        assertThatThrownBy(() -> exec("TRUNCATE finance.account_number")).isInstanceOf(SQLException.class);

        concurrentAndRepeatedSignupsNeverDuplicate();
        forcedCollisionsRetryAndExhaustionFailsCleanly();
    }

    void concurrentAndRepeatedSignupsNeverDuplicate() throws Exception {
        long customers = number("SELECT count(*) FROM identity.customer_profile");
        var start = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(10);
        UUID replayed = UUID.randomUUID();
        List<Future<?>> work = new ArrayList<>();
        for (int i = 0; i < 10; i++) {
            final int n = i;
            work.add(pool.submit(() -> {
                try (var writer = new Writer()) {
                    start.await();
                    // Eight different customers, and the same request sent twice at once.
                    if (n < 8) writer.register("together_" + n);
                    else writer.register(replayed, "twice");
                }
                return null;
            }));
        }
        start.countDown();
        for (var f : work) f.get(60, TimeUnit.SECONDS);
        pool.shutdown();
        assertThat(number("SELECT count(*) FROM identity.customer_profile")).isEqualTo(customers + 9);
        assertThat(number("SELECT count(*) FROM finance.opening_grant")).as("one opening grant each")
                .isEqualTo(number("SELECT count(*) FROM identity.customer_profile"));
        checkEveryWalletNumberedOnce();
    }

    void forcedCollisionsRetryAndExhaustionFailsCleanly() throws Exception {
        String taken = text("SELECT min(number) FROM finance.account_number");
        String original = text("SELECT pg_get_functiondef('finance.random_account_number()'::regprocedure)");
        // Replace the generator with a queue so the next numbers are chosen by the test.
        exec("CREATE TABLE public.queued_number (seq serial PRIMARY KEY, number text)",
                "GRANT USAGE ON SCHEMA public TO zk_finance_owner",
                "GRANT ALL ON public.queued_number, public.queued_number_seq_seq TO zk_finance_owner",
                """
                CREATE OR REPLACE FUNCTION finance.random_account_number() RETURNS text
                LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
                DECLARE v text;
                BEGIN
                    DELETE FROM public.queued_number WHERE seq = (SELECT min(seq) FROM public.queued_number)
                        RETURNING number INTO v;
                    RETURN v;
                END;
                $$
                """);
        try {
            // A taken number is skipped; the next one, with its leading zeros, is used.
            exec("INSERT INTO public.queued_number(number) VALUES ('" + taken + "'), ('0000000042')");
            try (var writer = new Writer()) {
                writer.register("collides");
            }
            assertThat(text("""
                    SELECT n.number FROM identity.customer_profile p JOIN finance.wallet_owner o ON o.customer_id = p.customer_id
                    JOIN finance.wallet w ON (w.ledger_id, w.owner_id) = (o.ledger_id, o.id)
                    JOIN finance.account_number n ON (n.ledger_id, n.account_id) = (w.ledger_id, w.account_id)
                    WHERE p.username = 'collides'
                    """)).isEqualTo("0000000042");

            // Twenty taken numbers: registration fails cleanly. No profile, wallet or opening grant remains.
            String before = fingerprint();
            exec("INSERT INTO public.queued_number(number) SELECT '" + taken + "' FROM generate_series(1, 20)");
            try (var writer = new Writer()) {
                assertThatThrownBy(() -> writer.register("exhausted")).hasMessageContaining("No account number available");
            }
            assertThat(fingerprint()).isEqualTo(before);

            // The failed registration rolled back everything, its use of the queue included. Empty it:
            // any other failure is raised, never retried as a collision (an empty queue gives NULL).
            exec("DELETE FROM public.queued_number");
            try (var writer = new Writer()) {
                assertThatThrownBy(() -> writer.register("not_a_collision")).hasMessageContaining("null value");
            }
            assertThat(fingerprint()).isEqualTo(before);
        } finally {
            exec(original);
        }
        try (var writer = new Writer()) {
            writer.register("generator_restored");
        }
        checkEveryWalletNumberedOnce();
    }
}
