package ng.zubekobo.core;

import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Internal signup entry point. Supply a server-resolved peer after browser checks. */
final class CustomerSignup {
    private final JdbcTemplate sql;
    private final TransactionTemplate reservation;
    private final Registration registration;
    private final SecretKeySpec key;

    CustomerSignup(JdbcTemplate sql, PlatformTransactionManager manager, byte[] sharedKey) {
        if (sharedKey.length < 32) throw new IllegalArgumentException("Missing throttle key material");
        this.sql = sql;
        reservation = new TransactionTemplate(manager);
        reservation.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
        registration = new Registration(sql, manager);
        key = new SecretKeySpec(sharedKey, "HmacSHA256");
    }

    // Zero is generic acceptance, including replay. Positive values are retry delays in seconds.
    int register(InetAddress peer, UUID request, String username, String display,
                 String password, boolean simulationAccepted) {
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("Signup requires independent transactions");
        }
        byte[] tag = clientTag(peer);
        int retry = reservation.execute(status ->
                sql.queryForObject("SELECT throttle.reserve_signup(?)", Integer.class, tag));
        if (retry != 0) return retry;

        // The quota commits before validation and hashing. Registration keeps its own atomic replay check.
        registration.register(request, username, display, password, simulationAccepted);
        return 0;
    }

    private byte[] clientTag(InetAddress peer) {
        try {
            var mac = Mac.getInstance("HmacSHA256");
            mac.init(key);
            mac.update("customer-signup/v1/client/".getBytes(StandardCharsets.US_ASCII));
            return mac.doFinal(peer.getAddress());
        } catch (GeneralSecurityException failure) {
            throw new IllegalStateException("Cannot derive signup throttle key", failure);
        }
    }
}
