package ng.zubekobo.core;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Customer side of bill payments. Same protocol as transfers: claim the key, lock, read fresh usage,
 * holds and available funds, decide in Java, record. A reserved bill is then attempted once right away
 * (outside the transaction) so a quick provider answer shows immediately. The worker does the rest.
 */
@Service
@ConditionalOnProperty(name = "zubekobo.bills.enabled", havingValue = "true")
class BillService {
    record Meter(String meterNumber, String billerName, String holder, String address) {}
    record Catalogue(List<Meter> meters) {}
    record Review(UUID intentId, String billerName, String meterNumber, String holder, String address,
                  long amountKobo, long feeKobo, Instant expiresAt) {}
    record Receipt(UUID id, String state, String reason, String billerName, String meterNumber, String holder,
                   long amountKobo, String token, Instant createdAt, Instant settledAt) {}
    record Decision(Receipt receipt, boolean replay) {}
    record Page(List<Receipt> items) {}

    private final CustomerDatabase db;
    private final BillProcessor processor;
    private final TransactionTemplate transaction;

    BillService(CustomerDatabase db, BillProcessor processor) {
        this.db = db;
        this.processor = processor;
        transaction = new TransactionTemplate(db.transactions);
        transaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    Catalogue catalogue() {
        return new Catalogue(db.sql.query("SELECT * FROM payments.bill_catalogue()", (row, n) -> new Meter(
                row.getString("r_meter"), row.getString("r_biller"), row.getString("r_holder"), row.getString("r_address"))));
    }

    Review review(String token, String meter, long amountKobo) {
        return db.sql.queryForObject("SELECT * FROM payments.create_bill_intent(?,?,?)", (row, n) -> new Review(
                row.getObject("r_intent", UUID.class), row.getString("r_biller"), row.getString("r_meter"),
                row.getString("r_holder"), row.getString("r_address"), row.getLong("r_amount"), row.getLong("r_fee"),
                row.getTimestamp("r_expires").toInstant()), SessionStore.digest(token), meter, amountKobo);
    }

    private record Claim(String status, UUID bill) {}
    private record Locked(long amount, boolean expired, TransferLimits.Policy policy, long used, long holds,
                          long available) {}

    Decision confirm(String token, UUID intent, UUID key, UUID trace) {
        byte[] digest = SessionStore.digest(token);
        Decision decision = null;
        for (int attempt = 0; decision == null; attempt++) {
            try {
                decision = transaction.execute(status -> reserve(digest, intent, key, trace));
            } catch (PessimisticLockingFailureException busy) {
                if (attempt == 2) throw busy;
            }
        }
        if (!decision.replay() && "PENDING".equals(decision.receipt().state())) {
            processor.attempt(decision.receipt().id());
            return new Decision(receipt(digest, decision.receipt().id()), false);
        }
        return decision;
    }

    private Decision reserve(byte[] digest, UUID intent, UUID key, UUID trace) {
        var claim = db.sql.queryForObject("SELECT * FROM payments.claim_bill(?,?,?,?)",
                (row, n) -> new Claim(row.getString("r_status"), row.getObject("r_bill", UUID.class)),
                digest, intent, key, UUID.randomUUID());
        if ("REPLAY".equals(claim.status())) return new Decision(receipt(digest, claim.bill()), true);
        var locked = db.sql.queryForObject("SELECT * FROM payments.lock_bill_reserve(?,?)", (row, n) -> new Locked(
                row.getLong("r_amount"), row.getBoolean("r_expired"),
                new TransferLimits.Policy(row.getString("r_tier"), row.getInt("r_policy"),
                        row.getLong("r_per_payment"), row.getLong("r_daily")),
                row.getLong("r_used"), row.getLong("r_holds"), row.getLong("r_available")), digest, intent);
        if (locked.expired()) throw new RegisteredTransfers.IntentExpired();
        // Java decides: tier, per-payment and daily limits (posted today plus every active hold), then funds.
        String reason = TransferLimits.decline(locked.policy(), Math.addExact(locked.used(), locked.holds()),
                locked.available(), locked.amount());
        db.sql.queryForObject("SELECT payments.record_bill(?,?,?,?,?,?,?,?)", String.class, digest, claim.bill(),
                intent, key, reason, locked.policy().tier(), locked.policy().version(), trace);
        return new Decision(receipt(digest, claim.bill()), false);
    }

    private static Receipt map(ResultSet row) throws SQLException {
        var settled = row.getTimestamp("r_settled");
        return new Receipt(row.getObject("r_id", UUID.class), row.getString("r_state"), row.getString("r_reason"),
                row.getString("r_biller"), row.getString("r_meter"), row.getString("r_holder"), row.getLong("r_amount"),
                row.getString("r_token"), row.getTimestamp("r_created").toInstant(),
                settled == null ? null : settled.toInstant());
    }

    private Receipt receipt(byte[] digest, UUID bill) {
        var rows = db.sql.query("SELECT * FROM payments.bill_receipt(?,?)", (row, n) -> map(row), digest, bill);
        if (rows.isEmpty()) throw new CustomerApi.NotFound();
        return rows.getFirst();
    }

    Receipt receipt(String token, UUID bill) { return receipt(SessionStore.digest(token), bill); }

    Page list(String token) {
        return new Page(db.sql.query("SELECT * FROM payments.bills(?, 30)", (row, n) -> map(row), SessionStore.digest(token)));
    }
}
