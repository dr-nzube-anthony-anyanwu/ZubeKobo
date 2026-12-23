package ng.zubekobo.core;

import java.net.InetAddress;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.JdbcTemplate;

/** Internal customer sessions only. Never reuse a demo capability or accept a caller-selected actor. */
final class CustomerSessions {
    record Session(String token, Instant idleUntil, Instant absoluteUntil) {
        @Override public String toString() { return "Customer session [redacted]"; }
    }

    record Result(Session session, int retryAfterSeconds) {
        @Override public String toString() { return "Customer session result [redacted]"; }
    }

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9_-]{43}");
    private final JdbcTemplate sql;
    private final CustomerLogin login;

    CustomerSessions(JdbcTemplate sql, CustomerLogin login) {
        this.sql = sql;
        this.login = login;
    }

    Result login(InetAddress peer, String username, String password) {
        var verified = login.verify(peer, username, password);
        if (verified.customerId() == null) return new Result(null, verified.retryAfterSeconds());

        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Session issued = sql.query("SELECT * FROM identity.issue_session(?,?,?)",
                rows -> rows.next() ? new Session(token, rows.getTimestamp(1).toInstant(),
                        rows.getTimestamp(2).toInstant()) : null,
                verified.customerId(), verified.version(), SessionStore.digest(token));
        return new Result(issued, 0);
    }

    void logout(String token) {
        if (token == null || !TOKEN.matcher(token).matches()) return;
        sql.queryForObject("SELECT identity.revoke_session(?)", (row, n) -> true, SessionStore.digest(token));
    }

    // Only explicit, verified activity may extend idle time. Polling must use current().
    Instant renew(String token) {
        if (token == null || !TOKEN.matcher(token).matches()) return null;
        return sql.queryForObject("SELECT identity.renew_session(?)", (row, n) -> {
            var deadline = row.getTimestamp(1);
            return deadline == null ? null : deadline.toInstant();
        }, SessionStore.digest(token));
    }

    // Read-only check. Activity renewal and authorization of protected writes are separate.
    UUID current(String token) {
        if (token == null || !TOKEN.matcher(token).matches()) return null;
        return sql.queryForObject("SELECT identity.session_actor(?)", UUID.class, SessionStore.digest(token));
    }
}
