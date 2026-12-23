package ng.zubekobo.core;

import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Locale;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** Internal customer login guard. Supply the trusted peer address, never a raw forwarded header. */
final class LoginThrottle {
    record Result(boolean verified, int retryAfterSeconds) {}
    private record Reservation(UUID ticket, int retrySeconds) {}
    private static final Pattern USERNAME = Pattern.compile("\\s*([A-Za-z0-9_]{3,32})\\s*");
    private final JdbcTemplate sql;
    private final SecretKeySpec key;

    LoginThrottle(JdbcTemplate sql, byte[] sharedKey) {
        if (sharedKey.length < 32) throw new IllegalArgumentException("Missing throttle key material");
        this.sql = sql;
        key = new SecretKeySpec(sharedKey, "HmacSHA256");
    }

    Result check(InetAddress peer, String username, Predicate<String> verify) {
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("Login checks require independent transactions");
        }
        if (username == null || username.length() > 128) return new Result(false, 0);
        var match = USERNAME.matcher(username);
        if (!match.matches()) return new Result(false, 0);
        var normalized = match.group(1).toLowerCase(Locale.ROOT);
        var reservation = sql.queryForObject("SELECT * FROM throttle.reserve(?,?)",
                (row, n) -> new Reservation(row.getObject("ticket", UUID.class), row.getInt("retry_seconds")),
                tag("client", peer.getAddress()), tag("account", normalized.getBytes(StandardCharsets.US_ASCII)));
        if (reservation.ticket() == null) return new Result(false, reservation.retrySeconds());

        // The reservation commits before expensive work. Failure or interruption keeps it until expiry.
        boolean verified = verify.test(normalized);
        if (verified) {
            sql.queryForObject("SELECT throttle.succeeded(?)", (row, n) -> true, reservation.ticket());
        }
        return new Result(verified, 0);
    }

    private byte[] tag(String scope, byte[] value) {
        try {
            var mac = Mac.getInstance("HmacSHA256");
            mac.init(key);
            mac.update(("customer-login/v1/" + scope + "/").getBytes(StandardCharsets.US_ASCII));
            return mac.doFinal(value);
        } catch (GeneralSecurityException failure) {
            throw new IllegalStateException("Cannot derive throttle key", failure);
        }
    }
}
