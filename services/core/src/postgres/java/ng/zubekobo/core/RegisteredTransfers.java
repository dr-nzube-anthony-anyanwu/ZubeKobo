package ng.zubekobo.core;

import java.nio.charset.StandardCharsets;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Transfers between registered wallets (phase B). Same protocol as the demo TransferStore:
 * claim the key, lock in a fixed order, read fresh balances and usage, decide in Java, then write the
 * decision, audit, outbox and entries in one transaction. PostgreSQL re-checks the evidence at commit.
 */
final class RegisteredTransfers {
    record Review(UUID intentId, String recipientName, String recipientReference, long amountKobo, long feeKobo,
                  Instant expiresAt) {}
    record Receipt(UUID id, String direction, long amountKobo, String currency, String state, String reason,
                   String counterparty, String counterpartyReference, String reference, Instant at) {}
    record Decision(Receipt receipt, boolean replay) {}
    record Page(List<Receipt> items, String nextCursor) {}
    record Limits(String tier, int policyVersion, long perPaymentKobo, long dailyKobo, long postedTodayKobo,
                  long activeHoldsKobo, long remainingKobo, Instant resetsAt, String currency) {}

    static final class IntentExpired extends RuntimeException {}

    private static final Pattern CURSOR = Pattern.compile("[0-9]{1,19}\\.[0-9a-f-]{36}");
    private final CustomerDatabase db;
    private final TransactionTemplate transaction;

    RegisteredTransfers(CustomerDatabase db) {
        this.db = db;
        transaction = new TransactionTemplate(db.transactions);
        transaction.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    }

    Review review(String token, String reference, long amountKobo) {
        return db.sql.queryForObject("SELECT * FROM payments.create_intent(?,?,?)", (row, n) -> new Review(
                row.getObject("r_intent", UUID.class), row.getString("r_name"), row.getString("r_reference"),
                row.getLong("r_amount"), row.getLong("r_fee"), row.getTimestamp("r_expires").toInstant()),
                SessionStore.digest(token), reference, amountKobo);
    }

    /** Phase H: the same review, to a ten-digit account number. Null when no such account exists. */
    Review reviewByNumber(String token, String number, long amountKobo) {
        var rows = db.sql.query("SELECT * FROM payments.create_intent_by_number(?,?,?)", (row, n) -> new Review(
                row.getObject("r_intent", UUID.class), row.getString("r_name"), row.getString("r_reference"),
                row.getLong("r_amount"), row.getLong("r_fee"), row.getTimestamp("r_expires").toInstant()),
                SessionStore.digest(token), number, amountKobo);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    Decision confirm(String token, UUID intent, UUID key, UUID trace) {
        return confirm(token, intent, key, trace, null);
    }

    /**
     * M4: {@code risk} is the Shield decision made just before this call (null when Shield is not in use).
     * A REVIEW holds the transfer instead of posting it: the money is reserved, a case is opened, and a
     * reviewer or the customer decides later. Retries with the same key answer with the same hold.
     */
    Decision confirm(String token, UUID intent, UUID key, UUID trace, RiskEngine.Decision risk) {
        byte[] digest = SessionStore.digest(token);
        for (int attempt = 0; ; attempt++) {
            try {
                return transaction.execute(status -> decide(digest, intent, key, trace, risk));
            } catch (PessimisticLockingFailureException busy) {
                if (attempt == 2) throw busy;
            }
        }
    }

    private record Claim(String status, UUID payment) {}
    private record Locked(UUID ledger, UUID source, UUID target, long amount, boolean expired,
                          TransferLimits.Policy policy, long used, long holds, long available) {}

    private Decision decide(byte[] digest, UUID intent, UUID key, UUID trace, RiskEngine.Decision risk) {
        var held = db.sql.query("SELECT * FROM payments.hold_for_key(?,?,?)",
                (row, n) -> row.getObject("r_payment", UUID.class), digest, key, intent);
        if (!held.isEmpty()) return new Decision(heldOrPosted(digest, held.getFirst()), true);
        var claim = db.sql.queryForObject("SELECT * FROM payments.claim(?,?,?,?)",
                (row, n) -> new Claim(row.getString("r_status"), row.getObject("r_payment", UUID.class)),
                digest, intent, key, UUID.randomUUID());
        if ("REPLAY".equals(claim.status())) return new Decision(receipt(digest, claim.payment()), true);

        var locked = db.sql.queryForObject("SELECT * FROM payments.lock_for_confirm(?,?)", (row, n) -> new Locked(
                row.getObject("r_ledger", UUID.class), row.getObject("r_source", UUID.class),
                row.getObject("r_target", UUID.class), row.getLong("r_amount"), row.getBoolean("r_expired"),
                new TransferLimits.Policy(row.getString("r_tier"), row.getInt("r_policy"),
                        row.getLong("r_per_payment"), row.getLong("r_daily")),
                row.getLong("r_used"), row.getLong("r_holds"), row.getLong("r_available")), digest, intent);
        // Rolling back also removes the claim, so the customer can review again.
        if (locked.expired()) throw new IntentExpired();

        // Active bill holds count against the daily limit and are already excluded from available funds.
        String reason = TransferLimits.decline(locked.policy(), Math.addExact(locked.used(), locked.holds()),
                locked.available(), locked.amount());
        String state = reason == null ? "POSTED" : "DECLINED";
        UUID payment = claim.payment();
        if (reason == null && risk != null && risk.review()) {
            db.sql.queryForObject("SELECT payments.hold_transfer(?,?,?,?,?)", UUID.class, digest, intent, key,
                    locked.policy().tier(), locked.policy().version());
            db.sql.queryForObject("SELECT security.open_review(?,?,?,?::real,?::real,?,string_to_array(?, ','),"
                    + "string_to_array(?, ','),?::jsonb)", UUID.class, digest, payment, locked.amount(), risk.score(),
                    risk.threshold(), risk.modelVersion(), String.join(",", risk.rules()), String.join(",", risk.reasons()),
                    toJson(risk.facts().json()));
            record(digest, risk, locked.amount(), payment);
            return new Decision(heldOrPosted(digest, payment), false);
        }
        UUID customer = db.sql.queryForObject("SELECT identity.session_actor(?)", UUID.class, digest);
        db.sql.update("""
                INSERT INTO payments.payment(id,customer_id,request_key,intent_id,ledger_id,source_account,
                    target_account,amount_kobo,currency,state,reason,tier,policy_version)
                VALUES (?,?,?,?,?,?,?,?,'NGN',?,?,?,?)
                """, payment, customer, key, intent, locked.ledger(), locked.source(), locked.target(),
                locked.amount(), state, reason, locked.policy().tier(), locked.policy().version());
        db.sql.update("INSERT INTO payments.audit(payment_id,trace_id) VALUES (?,?)", payment, trace);
        db.sql.update("INSERT INTO payments.outbox(payment_id,event_type) VALUES (?,?)",
                payment, "payment." + state.toLowerCase(Locale.ROOT));
        if (reason == null) {
            String line = "INSERT INTO payments.entry(payment_id,ledger_id,account_id,delta_kobo) VALUES (?,?,?,?)";
            db.sql.update(line, payment, locked.ledger(), locked.source(), Math.negateExact(locked.amount()));
            db.sql.update(line, payment, locked.ledger(), locked.target(), locked.amount());
            if (risk != null) record(digest, risk, locked.amount(), payment);
        }
        return new Decision(receipt(digest, payment), false);
    }

    private void record(byte[] digest, RiskEngine.Decision risk, long amount, UUID payment) {
        db.sql.queryForObject("SELECT security.record_risk(?,?,?,?::real,?,?,string_to_array(?, ','),?)", UUID.class,
                digest, amount, risk.targetHash(), risk.score(), risk.modelVersion(), risk.decision(),
                String.join(",", risk.rules()), payment);
    }

    private static String toJson(java.util.Map<String, Object> facts) {
        try {
            return tools.jackson.databind.json.JsonMapper.builder().build().writeValueAsString(facts);
        } catch (RuntimeException e) {
            throw new IllegalStateException("facts not serialisable", e);
        }
    }

    record Hold(UUID payment, long amountKobo, String state, String outcome, String counterparty, String number,
                Instant heldAt, Instant decidedAt, String reference) {}

    List<Hold> holds(String token) {
        return holds(SessionStore.digest(token));
    }

    private List<Hold> holds(byte[] digest) {
        return db.sql.query("SELECT * FROM payments.holds(?)", (row, n) -> new Hold(
                row.getObject("r_payment", UUID.class), row.getLong("r_amount"), row.getString("r_state"),
                row.getString("r_outcome"), row.getString("r_counterparty"), row.getString("r_number"),
                row.getTimestamp("r_held").toInstant(),
                row.getTimestamp("r_decided") == null ? null : row.getTimestamp("r_decided").toInstant(),
                row.getString("r_reference")), digest);
    }

    /** A held transfer as a receipt-shaped answer (state HELD), or the real receipt once it was released. */
    private Receipt heldOrPosted(byte[] digest, UUID payment) {
        var hold = holds(digest).stream().filter(h -> h.payment().equals(payment)).findFirst()
                .orElseThrow(CustomerApi.NotFound::new);
        if ("POSTED".equals(hold.state())) return receipt(digest, payment);
        String state = "HELD".equals(hold.state()) ? "HELD" : hold.outcome();  // REJECTED or CANCELLED
        return new Receipt(payment, "OUT", hold.amountKobo(), "NGN", state, null, hold.counterparty(), hold.number(),
                null, hold.heldAt());
    }

    private static Receipt map(ResultSet row) throws SQLException {
        return new Receipt(row.getObject("r_id", UUID.class), row.getString("r_direction"), row.getLong("r_amount"),
                row.getString("r_currency"), row.getString("r_state"), row.getString("r_reason"),
                row.getString("r_counterparty"), row.getString("r_counterparty_ref"), row.getString("r_reference"),
                row.getTimestamp("r_at").toInstant());
    }

    private Receipt receipt(byte[] digest, UUID payment) {
        var rows = db.sql.query("SELECT * FROM payments.receipt(?,?)", (row, n) -> map(row), digest, payment);
        if (rows.isEmpty()) throw new CustomerApi.NotFound();
        return rows.getFirst();
    }

    Receipt receipt(String token, UUID payment) {
        return receipt(SessionStore.digest(token), payment);
    }

    // The cursor is only a position. Authorization is re-applied to every page by payments.history.
    Page history(String token, String cursor, int limit) {
        OffsetDateTime beforeAt = null;
        UUID beforeId = null;
        if (cursor != null) {
            String position;
            try {
                position = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.US_ASCII);
            } catch (IllegalArgumentException e) {
                throw new CustomerApi.Malformed();
            }
            if (!CURSOR.matcher(position).matches()) throw new CustomerApi.Malformed();
            String[] parts = position.split("\\.", 2);
            long micros = Long.parseLong(parts[0]);
            beforeAt = OffsetDateTime.ofInstant(Instant.EPOCH.plus(micros, ChronoUnit.MICROS), ZoneOffset.UTC);
            beforeId = UUID.fromString(parts[1]);
        }
        var items = db.sql.query("SELECT * FROM payments.history(?,?,?,?)", (row, n) -> map(row),
                SessionStore.digest(token), beforeAt, beforeId, limit + 1);
        String next = null;
        if (items.size() > limit) {
            items = items.subList(0, limit);
            var last = items.getLast();
            long micros = ChronoUnit.MICROS.between(Instant.EPOCH, last.at());
            next = Base64.getUrlEncoder().withoutPadding()
                    .encodeToString((micros + "." + last.id()).getBytes(StandardCharsets.US_ASCII));
        }
        return new Page(List.copyOf(items), next);
    }

    Limits limits(String token) {
        var rows = db.sql.query("SELECT * FROM payments.limits(?)", (row, n) -> {
            var policy = new TransferLimits.Policy(row.getString("r_tier"), row.getInt("r_policy"),
                    row.getLong("r_per_payment"), row.getLong("r_daily"));
            long used = row.getLong("r_used");
            long holds = row.getLong("r_holds");
            return new Limits(policy.tier(), policy.version(), policy.perPaymentKobo(), policy.dailyKobo(), used,
                    holds, TransferLimits.remaining(policy, used, holds), row.getTimestamp("r_resets").toInstant(),
                    "NGN");
        }, SessionStore.digest(token));
        if (rows.isEmpty()) throw new CustomerApi.Unauthenticated();
        return rows.getFirst();
    }
}
