package ng.zubekobo.core;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.annotation.PreDestroy;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Finishes reserved bills under the service role zk_bills_worker, never a customer session.
 * One attempt: claim a lease in PostgreSQL and commit, call Go with no database lock held, record the
 * observation if the lease is still current, then settle on SUCCESS or release on FAILED.
 * PENDING, UNKNOWN and CONFLICT keep the hold. Settlement and release are idempotent in the database.
 */
@Component
@ConditionalOnProperty(name = "zubekobo.bills.enabled", havingValue = "true")
class BillProcessor {
    private static final Logger LOG = LoggerFactory.getLogger(BillProcessor.class);
    private final JdbcTemplate worker;
    private final HikariDataSource pool;
    private final ProviderClient provider;

    BillProcessor(ProviderClient provider, @Value("${spring.datasource.url}") String url,
                  @Value("${spring.datasource.username}") String username,
                  @Value("${spring.datasource.password:}") String password) {
        var config = new HikariConfig();
        config.setPoolName("zk-bills-worker");
        config.setJdbcUrl(url);
        config.setUsername(username);
        config.setPassword(password);
        config.setMaximumPoolSize(2);
        config.setConnectionInitSql("SET ROLE zk_bills_worker; SET lock_timeout = '5s'");
        this.pool = new HikariDataSource(config);
        this.worker = new JdbcTemplate(pool);
        this.provider = provider;
    }

    @PreDestroy
    void close() { pool.close(); }

    private record Attempt(int number, String method, String ref, UUID payment, long amount, String scenario, String trace) {}

    /** Runs at most one provider call for this bill. Safe to call from any thread at any time. */
    void attempt(UUID bill) {
        List<Attempt> claimed = worker.query("SELECT * FROM payments.claim_bill_attempt(?, interval '5 seconds')",
                (row, n) -> new Attempt(row.getInt("r_attempt"), row.getString("r_method"), row.getString("r_ref"),
                        row.getObject("r_payment", UUID.class), row.getLong("r_amount"), row.getString("r_scenario"),
                        row.getObject("r_trace", UUID.class).toString()), bill);
        if (claimed.isEmpty()) {
            apply(bill);  // a decisive outcome may already be recorded
            return;
        }
        var a = claimed.getFirst();
        // The signed scenario comes from the server-side meter fixture, never from the browser.
        var result = "PUT".equals(a.method())
                ? provider.submit(a.ref(), a.payment(), a.amount(), ProviderSigner.Scenario.valueOf(a.scenario()), a.trace())
                : provider.lookup(a.ref(), a.trace());
        Boolean recorded = worker.queryForObject("SELECT payments.observe_bill(?,?,?)", Boolean.class,
                bill, a.number(), result.outcome().name());
        if (!Boolean.TRUE.equals(recorded)) return;  // a newer attempt owns this bill now
        switch (result.outcome()) {
            case SUCCESS -> settle(bill);
            case FAILED -> release(bill);
            case CONFLICT -> LOG.warn("Bill provider reference conflict kept for investigation");
            default -> { }  // PENDING or UNKNOWN: keep the hold, the worker looks again later
        }
    }

    void settle(UUID bill) { worker.queryForObject("SELECT payments.settle_bill(?)", String.class, bill); }

    void release(UUID bill) { worker.queryForObject("SELECT payments.release_bill(?)", String.class, bill); }

    /** Applies a decisive outcome recorded earlier, for example after a crash between call and settlement. */
    private void apply(UUID bill) {
        for (var due : due(50)) {
            if (!due.bill().equals(bill)) continue;
            if ("SETTLE".equals(due.action())) settle(bill);
            if ("RELEASE".equals(due.action())) release(bill);
        }
    }

    record Due(UUID bill, String action) {}

    List<Due> due(int max) {
        return worker.query("SELECT * FROM payments.bills_due(?)",
                (row, n) -> new Due(row.getObject("r_bill", UUID.class), row.getString("r_action")), max);
    }
}
