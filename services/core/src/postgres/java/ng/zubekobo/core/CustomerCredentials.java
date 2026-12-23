package ng.zubekobo.core;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** Internal persistence only. A missing credential is not a public authentication response. */
final class CustomerCredentials {
    private final JdbcTemplate sql;

    CustomerCredentials(JdbcTemplate sql) {
        this.sql = sql;
    }

    void insert(UUID customer, CustomerPassword password) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("Credential insert requires the registration transaction");
        }
        sql.update("INSERT INTO identity.customer_credential(customer_id, password_hash) VALUES (?,?)",
                customer, password.encoded());
    }

    boolean matches(UUID customer, String candidate) {
        String encoded = sql.queryForObject("SELECT identity.credential_for(?)", String.class, customer);
        return encoded != null && CustomerPassword.restore(encoded).matches(candidate);
    }
}
