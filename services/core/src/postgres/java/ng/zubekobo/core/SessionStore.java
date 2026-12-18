package ng.zubekobo.core;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import static java.nio.charset.StandardCharsets.US_ASCII;

@Service
@ConditionalOnProperty(name = "zubekobo.sessions.enabled", havingValue = "true")
class SessionStore {
    record Account(UUID id, String owner, String currency, long postedKobo, long availableKobo) {}
    record Details(Instant expiresAt, String csrfToken, List<Account> accounts) {
        @Override public String toString() { return "Details[redacted]"; }
    }
    record Issued(String capability, Details details) {
        @Override public String toString() { return "Issued[redacted]"; }
    }
    static class Expired extends RuntimeException {}
    static class Forbidden extends RuntimeException {}
    static class Missing extends RuntimeException {}

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Base64.Encoder ENCODER = Base64.getUrlEncoder().withoutPadding();
    private final JdbcTemplate sql;

    SessionStore(JdbcTemplate sql) {
        this.sql = sql;
    }

    static byte[] digest(String value) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(value.getBytes(US_ASCII));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String csrf(String capability) {
        return ENCODER.encodeToString(digest("csrf:" + capability));
    }

    @Transactional
    public Issued create() {
        var bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String capability = ENCODER.encodeToString(bytes);
        UUID session = UUID.randomUUID();
        Instant expiry = sql.queryForObject("""
                INSERT INTO demo_session (id, token_hash, expires_at)
                VALUES (?, ?, CURRENT_TIMESTAMP + interval '30 minutes') RETURNING expires_at
                """, (rs, row) -> rs.getTimestamp(1).toInstant(), session, digest(capability));
        UUID opening = account(session, "Opening", "OPENING");
        seed(session, opening, "Ada", 10_000_000L);
        seed(session, opening, "Emeka", 3_000_000L);
        return new Issued(capability, new Details(expiry, csrf(capability), balances(session)));
    }

    private UUID account(UUID session, String owner, String kind) {
        UUID id = UUID.randomUUID();
        sql.update("INSERT INTO account (session_id,id,owner_ref,kind) VALUES (?,?,?,?)",
                session, id, owner, kind);
        return id;
    }

    private void seed(UUID session, UUID opening, String owner, long kobo) {
        UUID customer = account(session, owner, "CUSTOMER");
        UUID journal = UUID.randomUUID();
        sql.update("INSERT INTO journal (session_id,id,seed_ref) VALUES (?,?,?)", session, journal, owner);
        sql.update("""
                INSERT INTO entry (session_id,journal_id,line_no,account_id,delta_kobo)
                VALUES (?,?,1,?,?), (?,?,2,?,?)
                """, session, journal, opening, Math.negateExact(kobo), session, journal, customer, kobo);
    }

    static void verifyProof(String capability, String proof) {
        if (proof == null || !MessageDigest.isEqual(csrf(capability).getBytes(US_ASCII), proof.getBytes(US_ASCII))) {
            throw new Forbidden();
        }
    }

    @Transactional
    public Issued reset(String capability, String proof) {
        verifyProof(capability, proof);
        // PostgreSQL rechecks the predicate after waiting on a concurrent reset.
        int revoked = sql.update("""
                UPDATE demo_session SET revoked_at = clock_timestamp()
                WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > clock_timestamp()
                """, digest(capability));
        if (revoked != 1) throw new Expired();
        return create();
    }

    @Transactional
    public Details current(String capability) {
        UUID session = activeSession(capability);
        Instant expiry = sql.queryForObject("SELECT expires_at FROM demo_session WHERE id=?",
                (rs, row) -> rs.getTimestamp(1).toInstant(), session);
        return new Details(expiry, csrf(capability), balances(session));
    }

    @Transactional
    public List<Account> accounts(String capability) {
        return balances(activeSession(capability));
    }

    UUID activeSession(String capability) {
        var ids = sql.query("""
                SELECT id FROM demo_session WHERE token_hash = ?
                AND revoked_at IS NULL AND expires_at > clock_timestamp() FOR SHARE
                """, (rs, row) -> rs.getObject(1, UUID.class), digest(capability));
        if (ids.isEmpty()) throw new Expired();
        return ids.getFirst();
    }

    private List<Account> balances(UUID session) {
        return sql.query("""
                SELECT a.id, a.owner_ref, a.currency, sum(e.delta_kobo)::bigint AS posted
                FROM account a JOIN entry e ON (e.session_id,e.account_id) = (a.session_id,a.id)
                WHERE a.session_id = ? AND a.kind = 'CUSTOMER'
                GROUP BY a.session_id,a.id ORDER BY a.owner_ref
                """, (rs, row) -> {
            long posted = rs.getLong("posted");
            return new Account(rs.getObject("id", UUID.class), rs.getString("owner_ref"),
                    rs.getString("currency"), posted, posted);
        }, session);
    }

    @Scheduled(fixedDelayString = "PT15M")
    public void cleanup() {
        sql.queryForObject("SELECT purge_expired_sessions()", Long.class);
    }
}
