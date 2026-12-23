package ng.zubekobo.core;

import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/** Internal only. Registration is never proof of authentication. */
final class Registration {
    private static final Pattern USERNAME = Pattern.compile("\\s*[A-Za-z0-9_]{3,32}\\s*");
    private final JdbcTemplate sql;
    private final TransactionTemplate transaction;
    private final CustomerCredentials credentials;
    private final OpeningGrant grants;

    Registration(JdbcTemplate sql, PlatformTransactionManager manager) {
        this.sql = sql;
        transaction = new TransactionTemplate(manager);
        transaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        credentials = new CustomerCredentials(sql);
        grants = new OpeningGrant(sql, manager);
    }

    void register(UUID request, String username, String display, String password, boolean simulationAccepted) {
        if (!simulationAccepted || request == null || username == null || username.length() > 128
                || !USERNAME.matcher(username).matches() || display == null || display.isBlank()
                || display.codePointCount(0, display.length()) > 60
                || display.codePoints().anyMatch(c -> Character.isISOControl(c)
                        || Character.getType(c) == Character.SURROGATE)) {
            throw new IllegalArgumentException("Invalid registration input");
        }
        var encoded = CustomerPassword.hash(password);
        transaction.executeWithoutResult(status -> {
            UUID customer = UUID.randomUUID();
            String decision = sql.queryForObject("SELECT registration.begin_profile(?,?,?,?)",
                    String.class, request, customer, username, display);
            switch (decision) {
                case "REPLAY", "DUPLICATE", "CONFLICT" -> { return; }
                case "CREATED" -> credentials.insert(customer, encoded);
                default -> throw new IllegalStateException("Unknown registration decision");
            }
            UUID ledger = sql.queryForObject("SELECT id FROM finance.ledger", UUID.class);
            UUID owner = UUID.randomUUID();
            UUID account = UUID.randomUUID();
            sql.update("INSERT INTO finance.wallet_owner(ledger_id,id,customer_id) VALUES (?,?,?)",
                    ledger, owner, customer);
            sql.update("INSERT INTO finance.account(ledger_id,id,owner_id) VALUES (?,?,?)",
                    ledger, account, owner);
            sql.update("INSERT INTO finance.wallet(ledger_id,owner_id,account_id) VALUES (?,?,?)",
                    ledger, owner, account);
            UUID journal = grants.post(customer);
            sql.update("""
                    INSERT INTO registration.audit(request_id,customer_id,ledger_id,journal_id)
                    VALUES (?,?,?,?)
                    """, request, customer, ledger, journal);
            sql.update("INSERT INTO registration.outbox(request_id) VALUES (?)", request);
        });
    }
}
