package ng.zubekobo.core;

import java.security.MessageDigest;
import java.time.Instant;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Service
@ConditionalOnProperty(name = "zubekobo.sessions.enabled", havingValue = "true")
class TransferStore {
    private enum Kind { INTERNAL, PROVIDER }
    static class Invalid extends RuntimeException {}
    static class Conflict extends RuntimeException {}

    record Command(UUID source, UUID target, long amount) {
        Command {
            if (source.equals(target) || amount < 1 || amount > 100_000_000L) throw new Invalid();
        }
        private byte[] hash(Kind kind) {
            return SessionStore.digest(kind.name() + "|NGN|" + source + "|" + target + "|" + amount);
        }
    }
    record Receipt(UUID id, UUID sourceId, UUID targetId, long amountKobo, String currency,
                   String state, Instant createdAt, String reason) {}
    record Decision(Receipt payment, boolean replay) {}

    private final JdbcTemplate sql;
    private final SessionStore sessions;
    private final TransactionTemplate transaction;

    TransferStore(JdbcTemplate sql, SessionStore sessions, PlatformTransactionManager manager) {
        this.sql = sql;
        this.sessions = sessions;
        this.transaction = new TransactionTemplate(manager);
        transaction.setIsolationLevel(TransactionTemplate.ISOLATION_READ_COMMITTED);
    }

    Decision send(String capability, String proof, UUID key, Command command, UUID trace) {
        return decide(capability, proof, key, command, trace, Kind.INTERNAL);
    }

    // Internal test seam for an already approved instruction. No browser route.
    Decision reserveApproved(String capability, String proof, UUID key, Command command, UUID trace) {
        return decide(capability, proof, key, command, trace, Kind.PROVIDER);
    }

    private Decision decide(String capability, String proof, UUID key, Command command, UUID trace, Kind kind) {
        SessionStore.verifyProof(capability, proof);
        for (int attempt = 0; ; attempt++) {
            try {
                return transaction.execute(tx -> recordDecision(capability, key, command, trace, kind));
            } catch (PessimisticLockingFailureException ex) {
                if (attempt == 2) throw ex;
            }
        }
    }

    private Decision recordDecision(String capability, UUID key, Command command, UUID trace, Kind kind) {
        sql.execute("SET LOCAL lock_timeout = '2s'");
        UUID session = sessions.activeSession(capability);
        UUID payment = UUID.randomUUID();
        int claimed = sql.update("""
                INSERT INTO transfer_claim(session_id,kind,idempotency_key,request_hash,payment_id)
                VALUES (?,?,?,?,?) ON CONFLICT (session_id,kind,idempotency_key) DO NOTHING
                """, session, kind.name(), key, command.hash(kind), payment);
        if (claimed == 0) {
            return sql.queryForObject("""
                    SELECT payment_id,request_hash FROM transfer_claim
                    WHERE session_id=? AND kind=? AND idempotency_key=?
                    """, (rs, row) -> {
                if (!MessageDigest.isEqual(rs.getBytes(2), command.hash(kind))) throw new Conflict();
                return new Decision(receipt(session, rs.getObject(1, UUID.class)), true);
            }, session, kind.name(), key);
        }

        boolean provider = kind == Kind.PROVIDER;
        var locked = sql.query(provider ? "SELECT id,owner_ref FROM lock_reservation_accounts(?,?,?)"
                : "SELECT id,owner_ref FROM lock_transfer_accounts(?,?,?)",
                (rs, row) -> new Owner(rs.getObject(1, UUID.class), rs.getString(2)),
                session, command.source(), command.target());
        if (locked.size() != 2 || !locked.contains(new Owner(command.source(), "Ada"))) {
            throw new SessionStore.Missing();
        }
        // A new statement after both locks sees the latest committed entries and holds.
        long funds = sql.queryForObject("""
                SELECT posted-held FROM customer_funds WHERE session_id=? AND id=?
                """, Long.class, session, command.source());
        boolean approved = Math.subtractExact(funds, command.amount()) >= 0;
        String state = !approved ? "DECLINED" : provider ? "RESERVED" : "POSTED";
        int inserted = sql.update("""
                INSERT INTO payment(session_id,id,source_id,target_id,amount_kobo,currency,state,provider_ref)
                SELECT id,?,?,?,?,'NGN',?,? FROM demo_session
                WHERE id=? AND revoked_at IS NULL AND expires_at>clock_timestamp()
                """, payment, command.source(), command.target(), command.amount(),
                state, provider ? payment : null, session);
        if (inserted != 1) throw new SessionStore.Expired();
        sql.update("INSERT INTO payment_audit(session_id,payment_id,trace_id) VALUES (?,?,?)",
                session, payment, trace);
        sql.update("INSERT INTO outbox(session_id,payment_id,event_id,event_type) VALUES (?,?,?,?)",
                session, payment, UUID.randomUUID(), "payment." + state.toLowerCase(java.util.Locale.ROOT));
        if (approved && provider) {
            sql.update("INSERT INTO hold(session_id,payment_id,status) VALUES (?,?,'ACTIVE')", session, payment);
        } else if (approved) {
            UUID journal = UUID.randomUUID();
            sql.update("INSERT INTO journal(session_id,id,payment_id) VALUES (?,?,?)", session, journal, payment);
            String line = "INSERT INTO entry(session_id,journal_id,line_no,account_id,delta_kobo) VALUES (?,?,?,?,?)";
            sql.update(line, session, journal, 1, command.source(), Math.negateExact(command.amount()));
            sql.update(line, session, journal, 2, command.target(), command.amount());
        }
        return new Decision(receipt(session, payment), false);
    }

    private record Owner(UUID id, String name) {}

    private Receipt receipt(UUID session, UUID id) {
        return sql.queryForObject("""
                SELECT p.source_id,p.target_id,p.amount_kobo,p.currency,coalesce(r.state,p.state),p.created_at
                FROM payment p LEFT JOIN provider_progress r ON (r.session_id,r.id)=(p.session_id,p.id)
                WHERE p.session_id=? AND p.id=?
                """, (rs, row) -> new Receipt(id, rs.getObject(1, UUID.class), rs.getObject(2, UUID.class),
                rs.getLong(3), rs.getString(4), rs.getString(5), rs.getTimestamp(6).toInstant(),
                rs.getString(5).equals("DECLINED") ? "INSUFFICIENT_FUNDS" : null), session, id);
    }
}
