package ng.zubekobo.core;

import java.net.InetAddress;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/** Internal credential check only. Session issuance must recheck current eligibility. */
final class CustomerLogin {
    record Result(UUID customerId, UUID version, int retryAfterSeconds) {
        @Override public String toString() { return "Login result [redacted]"; }
    }

    private final JdbcTemplate sql;
    private final LoginThrottle throttle;
    private final Runnable comparisonCompleted;
    // Created once per service, outside the request path. Never stored in PostgreSQL.
    private final CustomerPassword fallback = CustomerPassword.hash(UUID.randomUUID().toString());

    CustomerLogin(JdbcTemplate sql, LoginThrottle throttle) {
        this(sql, throttle, () -> {});
    }

    CustomerLogin(JdbcTemplate sql, LoginThrottle throttle, Runnable comparisonCompleted) {
        this.sql = sql;
        this.throttle = throttle;
        this.comparisonCompleted = comparisonCompleted;
    }

    Result verify(InetAddress peer, String username, String password) {
        // Keep the matched identity local to this attempt, even on a shared service.
        class Attempt {
            private UUID verified;
            private UUID version;

            boolean check(String normalized) {
                record Credential(UUID id, CustomerPassword hash, UUID version) {}
                var credential = sql.query("SELECT * FROM identity.login_candidate(?)",
                        rows -> {
                            if (!rows.next()) return new Credential(null, fallback, null);
                            return new Credential(rows.getObject(1, UUID.class), CustomerPassword.restore(rows.getString(2)),
                                    rows.getObject(3, UUID.class));
                        }, normalized);
                boolean matches = credential.hash().matches(password);
                comparisonCompleted.run();
                if (matches) {
                    verified = credential.id();
                    version = credential.version();
                }
                return verified != null;
            }
        }
        var attempt = new Attempt();
        var decision = throttle.check(peer, username, attempt::check);
        return new Result(attempt.verified, attempt.version, decision.retryAfterSeconds());
    }
}
