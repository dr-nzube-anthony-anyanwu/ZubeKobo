package ng.zubekobo.core;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Internal registration step. Joins the caller's transaction and never accepts an amount or account. */
final class OpeningGrant {
    private static final long CREDIT_KOBO = 10_000_000L;
    private record Target(UUID ledger, UUID owner, UUID opening, UUID wallet, UUID existing) {}

    private final JdbcTemplate sql;
    private final TransactionTemplate transaction;

    OpeningGrant(JdbcTemplate sql, PlatformTransactionManager manager) {
        this.sql = sql;
        this.transaction = new TransactionTemplate(manager);
    }

    UUID post(UUID customer) {
        return transaction.execute(status -> {
            var target = sql.queryForObject("SELECT * FROM finance.lock_opening_accounts(?)",
                    (row, n) -> new Target(row.getObject("ledger_id", UUID.class),
                            row.getObject("owner_id", UUID.class), row.getObject("opening_id", UUID.class),
                            row.getObject("wallet_account", UUID.class), row.getObject("prior_journal", UUID.class)),
                    customer);
            if (target.existing() != null) return target.existing();

            UUID journal = UUID.randomUUID();
            sql.update("INSERT INTO finance.opening_grant(ledger_id, journal_id, owner_id) VALUES (?,?,?)",
                    target.ledger(), journal, target.owner());
            entry(target.ledger(), journal, target.opening(), Math.negateExact(CREDIT_KOBO));
            entry(target.ledger(), journal, target.wallet(), CREDIT_KOBO);
            return journal;
        });
    }

    private void entry(UUID ledger, UUID journal, UUID account, long delta) {
        sql.update("""
                INSERT INTO finance.opening_entry(ledger_id, journal_id, account_id, delta_kobo)
                VALUES (?,?,?,?)
                """, ledger, journal, account, delta);
    }
}
