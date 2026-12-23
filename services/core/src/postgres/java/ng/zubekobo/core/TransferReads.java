package ng.zubekobo.core;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@ConditionalOnProperty(name = "zubekobo.sessions.enabled", havingValue = "true")
// activeSession holds FOR SHARE until each lookup finishes, so reset cannot interleave.
@Transactional
class TransferReads {
    record Receipt(UUID reference, String sender, String recipient, long amountKobo,
                   String currency, long feeKobo, Instant createdAt, boolean simulated) {}
    record Detail(UUID id, UUID sourceId, UUID targetId, long amountKobo, String currency,
                  String state, Instant createdAt, String reason, Receipt receipt) {}
    record Line(int lineNo, UUID accountId, long deltaKobo) {}
    record Ledger(UUID id, String state, String currency, List<Line> lines) {}
    record Activity(UUID id, Instant createdAt, String counterparty, long deltaKobo, String currency) {}
    record Page(List<Activity> items, String nextCursor) {}

    private final JdbcTemplate sql;
    private final SessionStore sessions;

    TransferReads(JdbcTemplate sql, SessionStore sessions) {
        this.sql = sql;
        this.sessions = sessions;
    }

    private static UUID resource(String text) {
        try {
            UUID id = UUID.fromString(text);
            if (id.toString().equalsIgnoreCase(text)) return id;
        } catch (IllegalArgumentException ignored) {
            // Malformed and unavailable object references have the same public result.
        }
        throw new SessionStore.Missing();
    }

    public Detail detail(String capability, String id) {
        return payment(sessions.activeSession(capability), resource(id));
    }

    private Detail payment(UUID session, UUID id) {
        var rows = sql.query("""
                SELECT p.source_id,p.target_id,p.amount_kobo,p.currency,p.state,p.created_at,
                       s.owner_ref AS sender,t.owner_ref AS recipient
                FROM payment p
                JOIN account s ON (s.session_id,s.id)=(p.session_id,p.source_id)
                JOIN account t ON (t.session_id,t.id)=(p.session_id,p.target_id)
                WHERE p.session_id=? AND p.id=? AND p.provider_ref IS NULL
                """, (rs, row) -> {
            var created = rs.getTimestamp("created_at").toInstant();
            long amount = rs.getLong("amount_kobo");
            String currency = rs.getString("currency");
            String state = rs.getString("state");
            var receipt = "POSTED".equals(state)
                    ? new Receipt(id, rs.getString("sender"), rs.getString("recipient"),
                            amount, currency, 0, created, true) : null;
            return new Detail(id, rs.getObject("source_id", UUID.class), rs.getObject("target_id", UUID.class),
                    amount, currency, state, created, "DECLINED".equals(state) ? "INSUFFICIENT_FUNDS" : null, receipt);
        }, session, id);
        if (rows.isEmpty()) throw new SessionStore.Missing();
        return rows.getFirst();
    }

    public Ledger ledger(String capability, String id) {
        UUID session = sessions.activeSession(capability);
        var payment = payment(session, resource(id));
        var lines = sql.query("""
                SELECT e.line_no,e.account_id,e.delta_kobo FROM journal j
                JOIN entry e ON (e.session_id,e.journal_id)=(j.session_id,j.id)
                WHERE j.session_id=? AND j.payment_id=? ORDER BY e.line_no
                """, (rs,row) -> new Line(rs.getInt(1),rs.getObject(2,UUID.class),rs.getLong(3)),
                session,payment.id());
        return new Ledger(payment.id(), payment.state(), payment.currency(), lines);
    }

    public Page history(String capability, String id, int limit, String cursor) {
        UUID session = sessions.activeSession(capability);
        UUID account = resource(id);
        if (!sql.queryForObject("""
                SELECT EXISTS (SELECT FROM account WHERE session_id=? AND id=? AND kind='CUSTOMER')
                """, Boolean.class, session, account)) throw new SessionStore.Missing();
        UUID before = cursor == null ? null : HistoryCursor.decode(capability, account, cursor);
        var rows = sql.query("""
                SELECT p.id,p.created_at,other.owner_ref,e.delta_kobo,p.currency
                FROM payment p
                JOIN journal j ON (j.session_id,j.payment_id)=(p.session_id,p.id)
                JOIN entry e ON (e.session_id,e.journal_id)=(j.session_id,j.id)
                JOIN account other ON other.session_id=p.session_id AND other.id=
                    CASE WHEN p.source_id=e.account_id THEN p.target_id ELSE p.source_id END
                WHERE p.session_id=? AND e.account_id=? AND p.state='POSTED'
                  AND (p.source_id=? OR p.target_id=?)
                  AND (?::uuid IS NULL OR (p.created_at,p.id) < (
                      SELECT created_at,id FROM payment WHERE session_id=? AND id=?))
                ORDER BY p.created_at DESC,p.id DESC LIMIT ?
                """, (rs,row) -> new Activity(rs.getObject(1,UUID.class),rs.getTimestamp(2).toInstant(),
                        rs.getString(3),rs.getLong(4),rs.getString(5)),
                session,account,account,account,before,session,before,limit+1);
        if (rows.size() <= limit) return new Page(rows,null);
        var items = rows.subList(0,limit);
        return new Page(items,HistoryCursor.encode(capability,account,items.getLast().id()));
    }
}
