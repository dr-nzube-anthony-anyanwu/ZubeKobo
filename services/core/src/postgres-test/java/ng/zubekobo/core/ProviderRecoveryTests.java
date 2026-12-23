package ng.zubekobo.core;

import java.io.IOException;
import java.sql.DriverManager;
import java.security.SecureRandom;
import java.time.Clock;
import java.util.ArrayList;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;

import static ng.zubekobo.core.ProviderClient.Outcome.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class ProviderRecoveryTests {
    record Fixture(SessionStore.Issued wallet, UUID key, TransferStore.Command command, UUID id) {
        @Override public String toString() { return "Reservation fixture"; }
    }

    static class Core implements AutoCloseable {
        final SingleConnectionDataSource source;
        final JdbcTemplate sql;
        final DataSourceTransactionManager manager;
        final SessionStore sessions;
        final TransferStore transfers;

        Core(PostgreSQLContainer db) throws Exception {
            String url = TestDatabase.currentUrl(db);
            source = new SingleConnectionDataSource(DriverManager.getConnection(url, db.getUsername(), db.getPassword()), true);
            sql = new JdbcTemplate(source);
            sql.execute("SET ROLE zk_runtime");
            manager = new DataSourceTransactionManager(source);
            sessions = new SessionStore(sql);
            transfers = new TransferStore(sql, sessions, manager);
        }

        Fixture reserve() {
            var wallet = new TransactionTemplate(manager).execute(tx -> sessions.create());
            UUID target = sql.queryForObject("SELECT id FROM account WHERE session_id=? AND kind='CLEARING'",
                    UUID.class, sessions.activeSession(wallet.capability()));
            var command = new TransferStore.Command(wallet.details().accounts().getFirst().id(), target, 7_000_000);
            UUID key = UUID.randomUUID();
            var held = transfers.reserveApproved(wallet.capability(), wallet.details().csrfToken(), key, command, UUID.randomUUID());
            return new Fixture(wallet, key, command, held.payment().id());
        }

        ProviderRecovery worker(ProviderClient.Transport transport) {
            var client = new ProviderClient(new SecureRandom().generateSeed(32), Clock.systemUTC(), transport);
            return new ProviderRecovery(sql, sessions, manager, client);
        }

        void verifyHeld(Fixture f) {
            var replay = transfers.reserveApproved(f.wallet.capability(), f.wallet.details().csrfToken(),
                    f.key, f.command, UUID.randomUUID());
            assertThat(replay.replay()).isTrue();
            assertThat(replay.payment().state()).isEqualTo("UNKNOWN");
            assertThat(replay.payment().id()).isEqualTo(f.id);
            var source = sessions.accounts(f.wallet.capability()).getFirst();
            assertThat(source.postedKobo()).isEqualTo(10_000_000);
            assertThat(source.availableKobo()).isEqualTo(3_000_000);
            assertThat(sql.queryForObject("SELECT count(*) FROM journal WHERE payment_id=?", Integer.class, f.id)).isZero();
            assertThat(sql.queryForObject("SELECT count(*) FROM ledger_issue", Integer.class)).isZero();
        }

        public void close() { source.destroy(); }
    }

    @Test
    void lostReplySurvivesDatabaseRestartAndOnlyLooksUpOriginalReference() throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                    .cleanDisabled(true).load().migrate();
            Fixture f;
            var methods = new ArrayList<String>();
            try (var core = new Core(db)) {
                f = core.reserve();
                var worker = core.worker(request -> {
                    assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
                    assertThat(request.path()).isEqualTo("/internal/v1/payments/" + f.id);
                    methods.add(request.method());
                    return CompletableFuture.failedFuture(new IOException());
                });
                assertThat(worker.dispatch(f.wallet.capability(), f.wallet.details().csrfToken(), f.id,
                        ProviderSigner.Scenario.DELAYED_SUCCESS)).isEqualTo(UNKNOWN);
                core.verifyHeld(f);
            }
            TestDatabase.restart(db);
            try (var core = new Core(db)) {
                core.verifyHeld(f);
                var other = core.reserve();
                var worker = core.worker(request -> {
                    assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
                    assertThat(request.path()).isEqualTo("/internal/v1/payments/" + f.id);
                    methods.add(request.method());
                    int n = methods.size();
                    return CompletableFuture.completedFuture(new ProviderClient.Reply(n == 2 ? 404 : 200,
                            request.headers().get("X-Trace-Id"), "application/json",
                            n == 3 ? "{\"status\":\"PENDING\"}" : "{\"status\":\"SUCCESS\"}"));
                });
                assertThrows(SessionStore.Missing.class, () ->
                        worker.lookup(other.wallet.capability(), other.wallet.details().csrfToken(), f.id));
                String capability = f.wallet.capability();
                String proof = f.wallet.details().csrfToken();
                assertThat(worker.dispatch(capability, proof, f.id, ProviderSigner.Scenario.DELAYED_SUCCESS)).isEqualTo(UNKNOWN);
                assertThat(worker.lookup(capability, proof, f.id)).isEqualTo(UNKNOWN);
                core.verifyHeld(f);
                assertThat(worker.lookup(capability, proof, f.id)).isEqualTo(PENDING);
                core.verifyHeld(f);
                assertThat(worker.lookup(capability, proof, f.id)).isEqualTo(SUCCESS);
                assertThat(worker.lookup(capability, proof, f.id)).isEqualTo(SUCCESS);
                assertThat(methods).containsExactly("PUT", "GET", "GET", "GET");
                core.verifyHeld(f); // Settlement is a separate transaction in a later milestone.
            }
        }
    }
}
