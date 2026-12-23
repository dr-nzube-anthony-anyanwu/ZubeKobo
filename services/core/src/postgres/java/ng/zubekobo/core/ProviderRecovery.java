package ng.zubekobo.core;

import java.util.Objects;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

import static ng.zubekobo.core.ProviderClient.Outcome;

/** Explicit worker steps for synthetic fixtures. No scheduler or HTTP route. */
final class ProviderRecovery {
    private record Progress(UUID reference, long amount, int number, boolean live, Outcome outcome) {
        boolean terminal() {
            return outcome == Outcome.SUCCESS || outcome == Outcome.FAILED || outcome == Outcome.CONFLICT;
        }
    }

    private record Claim(Progress previous, UUID trace) {}

    private final JdbcTemplate sql;
    private final SessionStore sessions;
    private final TransactionTemplate transaction;
    private final ProviderClient client;

    ProviderRecovery(JdbcTemplate sql, SessionStore sessions, PlatformTransactionManager manager, ProviderClient client) {
        this.sql = sql;
        this.sessions = sessions;
        this.client = client;
        transaction = new TransactionTemplate(manager);
        transaction.setIsolationLevel(TransactionTemplate.ISOLATION_READ_COMMITTED);
    }

    Outcome dispatch(String capability, String proof, UUID payment, ProviderSigner.Scenario scenario) {
        return run(capability, proof, payment, Objects.requireNonNull(scenario));
    }

    Outcome lookup(String capability, String proof, UUID payment) {
        return run(capability, proof, payment, null);
    }

    private Outcome run(String capability, String proof, UUID payment, ProviderSigner.Scenario scenario) {
        SessionStore.verifyProof(capability, proof);
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("Provider call requires a committed reservation");
        }
        var claim = transaction.execute(tx -> {
            UUID session = sessions.activeSession(capability);
            var p = lock(session, payment);
            boolean first = p.number == 0;
            if (first && scenario == null) throw new SessionStore.Missing();
            if (p.terminal() || (!first && scenario != null) || (p.live && p.outcome == null)) {
                return new Claim(p, null);
            }
            UUID trace = UUID.randomUUID();
            sql.update("""
                    INSERT INTO provider_attempt(session_id,payment_id,attempt_no,trace_id,method)
                    VALUES (?,?,?,?,?)
                    """, session, payment, Math.incrementExact(p.number), trace, first ? "PUT" : "GET");
            return new Claim(p, trace);
        });

        var previous = claim.previous;
        if (claim.trace == null) return previous.outcome == null ? Outcome.UNKNOWN : previous.outcome;

        // No database transaction or account lock spans the provider call.
        String ref = previous.reference.toString();
        String trace = claim.trace.toString();
        var reply = scenario == null ? client.lookup(ref, trace)
                : client.submit(ref, payment, previous.amount, scenario, trace);

        return transaction.execute(tx -> {
            UUID session = sessions.activeSession(capability);
            var latest = lock(session, payment);
            if (latest.number != previous.number + 1 || !latest.live || latest.outcome != null
                    || !latest.reference.toString().equals(reply.reference())) {
                return Outcome.UNKNOWN;
            }
            sql.update("""
                    INSERT INTO provider_observation(session_id,payment_id,attempt_no,outcome)
                    VALUES (?,?,?,?)
                    """, session, payment, latest.number, reply.outcome().name());
            return reply.outcome();
        });
    }

    private Progress lock(UUID session, UUID payment) {
        sql.execute("SET LOCAL lock_timeout = '2s'");
        if (sql.queryForObject("SELECT lock_provider_payment(?,?)", UUID.class, session, payment) == null) {
            throw new SessionStore.Missing();
        }
        var rows = sql.query("""
                SELECT provider_ref,amount_kobo,attempt_no,lease_until > clock_timestamp(),outcome
                FROM provider_progress WHERE session_id=? AND id=?
                """, (rs, row) -> new Progress(rs.getObject(1, UUID.class), rs.getLong(2), rs.getInt(3),
                rs.getBoolean(4), rs.getString(5) == null ? null : Outcome.valueOf(rs.getString(5))), session, payment);
        if (rows.isEmpty()) throw new SessionStore.Missing();
        return rows.getFirst();
    }
}
