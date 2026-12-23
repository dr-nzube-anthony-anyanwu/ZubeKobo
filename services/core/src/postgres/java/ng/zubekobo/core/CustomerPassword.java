package ng.zubekobo.core;

import java.util.regex.Pattern;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** Only the encoded value crosses the registration transaction boundary. */
final class CustomerPassword {
    private static final Argon2PasswordEncoder ENCODER = new Argon2PasswordEncoder(16, 32, 1, 19456, 2);
    // Reject unexpected cost parameters before giving any stored value to the encoder.
    private static final Pattern FORMAT = Pattern.compile(
            Pattern.quote("$argon2id$v=19$m=19456,t=2,p=1$") + "[A-Za-z0-9+/]{22}\\$[A-Za-z0-9+/]{43}");
    private final String encoded;

    private CustomerPassword(String encoded) {
        this.encoded = encoded;
    }

    static CustomerPassword hash(String raw) {
        requireOutsideTransaction();
        if (!valid(raw)) throw new IllegalArgumentException("Invalid password input");
        return restore(PasswordWork.run(() -> ENCODER.encode(raw)));
    }

    static CustomerPassword restore(String encoded) {
        if (encoded == null || !FORMAT.matcher(encoded).matches()) {
            throw new IllegalArgumentException("Invalid credential format");
        }
        return new CustomerPassword(encoded);
    }

    boolean matches(String raw) {
        requireOutsideTransaction();
        return valid(raw) && PasswordWork.run(() -> ENCODER.matches(raw, encoded));
    }

    private static boolean valid(String raw) {
        if (raw == null || raw.length() > 256) return false;
        int length = raw.codePointCount(0, raw.length());
        return length >= 15 && length <= 128
                && raw.codePoints().noneMatch(c -> c >= Character.MIN_SURROGATE && c <= Character.MAX_SURROGATE);
    }

    private static void requireOutsideTransaction() {
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("Password work must precede the database transaction");
        }
    }

    String encoded() { return encoded; }

    @Override public String toString() { return "CustomerPassword[redacted]"; }
}
