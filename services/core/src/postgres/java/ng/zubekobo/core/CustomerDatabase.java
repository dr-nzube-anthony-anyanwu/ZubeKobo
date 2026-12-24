package ng.zubekobo.core;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.stereotype.Component;

/**
 * A small pool for registered customer work. Each connection switches into zk_customer_approved, which
 * the runtime login can assume but does not inherit. The demo pool never carries these privileges.
 * Phase I: zk_customer_approved is zk_customer_app plus the money functions. Builds before phase I use
 * zk_customer_app and never check transaction approval, so after the upgrade they cannot move money.
 * Not exposed as a DataSource bean, so Spring's own demo DataSource stays unchanged.
 */
@Component
@ConditionalOnProperty(name = "zubekobo.customers.enabled", havingValue = "true")
class CustomerDatabase {
    final JdbcTemplate sql;
    final DataSourceTransactionManager transactions;
    /** Simulated verification decisions only. The customer role cannot record a decision. */
    final JdbcTemplate decider;
    private final HikariDataSource pool;
    private final HikariDataSource deciderPool;

    CustomerDatabase(@Value("${spring.datasource.url}") String url,
                     @Value("${spring.datasource.username}") String username,
                     @Value("${spring.datasource.password:}") String password) {
        var config = new HikariConfig();
        config.setPoolName("zk-customer");
        config.setJdbcUrl(url);
        config.setUsername(username);
        config.setPassword(password);
        config.setMaximumPoolSize(3);
        config.setConnectionInitSql("SET ROLE zk_customer_approved; SET lock_timeout = '5s'");
        pool = new HikariDataSource(config);
        sql = new JdbcTemplate(pool);
        transactions = new DataSourceTransactionManager(pool);
        // Fail at startup with a clear message instead of on the first customer request.
        Boolean ready = sql.queryForObject("""
                SELECT to_regprocedure('portal.customer_self(bytea)') IS NOT NULL
                   AND to_regprocedure('payments.limits(bytea)') IS NOT NULL
                   AND to_regprocedure('verify.status(bytea)') IS NOT NULL
                """, Boolean.class);
        if (!Boolean.TRUE.equals(ready)) {
            pool.close();
            throw new IllegalStateException(
                    "Customer accounts are not provisioned. Run scripts/Enable-CustomerAccounts.ps1 first.");
        }
        var verifier = new HikariConfig();
        verifier.setPoolName("zk-verify-decider");
        verifier.setJdbcUrl(url);
        verifier.setUsername(username);
        verifier.setPassword(password);
        verifier.setMaximumPoolSize(1);
        verifier.setConnectionInitSql("SET ROLE zk_verify_decider; SET lock_timeout = '5s'");
        deciderPool = new HikariDataSource(verifier);
        decider = new JdbcTemplate(deciderPool);
    }

    @PreDestroy
    void close() {
        deciderPool.close();
        pool.close();
    }
}
