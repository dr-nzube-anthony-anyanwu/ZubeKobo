package ng.zubekobo.core;

import java.sql.DriverManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import static org.assertj.core.api.Assertions.assertThat;

/** Starts the real provision profile, as Enable-CustomerAccounts.ps1 does, without exiting the JVM. */
@Testcontainers
@ActiveProfiles("provision")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"zubekobo.provision.exit=false", "spring.jpa.hibernate.ddl-auto=none"})
@DirtiesContext
class ProvisionProfileTests {
    @Container static final PostgreSQLContainer db = TestDatabase.create();
    @Autowired ProvisionRunner runner;

    @DynamicPropertySource
    static void configure(DynamicPropertyRegistry props) throws Exception {
        TestDatabase.provisionRuntime(db);
        for (String prefix : new String[]{"spring.datasource.", "spring.flyway."}) {
            props.add(prefix + "url", db::getJdbcUrl);
            props.add(prefix + (prefix.contains("flyway") ? "user" : "username"), db::getUsername);
            props.add(prefix + "password", db::getPassword);
        }
        props.add("admin", db::getPassword);
        props.add("zubekobo.provision.admin-user", db::getUsername);
    }

    @Test
    void provisionProfileStartsAndCreatesCustomerSchemas() throws Exception {
        assertThat(runner.failure()).isNull();
        assertThat(runner.report()).isNotNull();
        // identity 6, finance 5, staff 4, registration 1, throttle 2, verify 4, payments 5, portal 2, command 2, security 1
        assertThat(runner.report().migrationsApplied()).isEqualTo(36);  // M4: payments V6 and security V2; story v2: verify V5; M8.3: identity V7
        try (var c = DriverManager.getConnection(db.getJdbcUrl(), db.getUsername(), db.getPassword());
             var rows = c.createStatement().executeQuery(
                     "SELECT to_regprocedure('portal.customer_self(bytea)') IS NOT NULL")) {
            rows.next();
            assertThat(rows.getBoolean(1)).isTrue();
        }
    }
}
