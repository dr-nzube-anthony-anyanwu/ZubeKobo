package ng.zubekobo.core;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Two small pools for Command. Sign-in uses zk_staff_auth, which only runs staff sign-in and session
 * functions. Reads and decisions use zk_command_staff, which only runs command functions. The runtime
 * login may switch into each role but inherits neither, so customer and demo pools never reach them.
 */
@Component
@ConditionalOnProperty(name = "zubekobo.command.enabled", havingValue = "true")
class StaffDatabase {
    final JdbcTemplate auth;
    final JdbcTemplate command;
    private final HikariDataSource authPool;
    private final HikariDataSource commandPool;

    StaffDatabase(@Value("${spring.datasource.url}") String url,
                  @Value("${spring.datasource.username}") String username,
                  @Value("${spring.datasource.password:}") String password) {
        authPool = pool("zk-staff-auth", "zk_staff_auth", url, username, password);
        auth = new JdbcTemplate(authPool);
        Boolean ready = auth.queryForObject(
                "SELECT to_regprocedure('staff.complete_challenge(bytea,bigint,bytea,bytea,uuid)') IS NOT NULL",
                Boolean.class);
        if (!Boolean.TRUE.equals(ready)) {
            authPool.close();
            throw new IllegalStateException("Command is not provisioned. Run scripts/Enable-CustomerAccounts.ps1 first.");
        }
        commandPool = pool("zk-command", "zk_command_staff", url, username, password);
        command = new JdbcTemplate(commandPool);
    }

    private static HikariDataSource pool(String name, String role, String url, String username, String password) {
        var config = new HikariConfig();
        config.setPoolName(name);
        config.setJdbcUrl(url);
        config.setUsername(username);
        config.setPassword(password);
        config.setMaximumPoolSize(2);
        config.setConnectionInitSql("SET ROLE " + role + "; SET lock_timeout = '5s'");
        return new HikariDataSource(config);
    }

    @PreDestroy
    void close() {
        commandPool.close();
        authPool.close();
    }
}
