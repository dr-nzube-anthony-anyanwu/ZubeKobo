package ng.zubekobo.core;

import java.nio.file.Path;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.stereotype.Component;

/**
 * One-off privileged setup, started only by scripts/Enable-CustomerAccounts.ps1 with the provision
 * profile. Uses the local administrator credential, runs RegisteredProvisioning and exits.
 */
@Component
@ConditionalOnProperty(name = "zubekobo.provision.enabled", havingValue = "true")
class ProvisionRunner implements ApplicationRunner {
    private static final Logger LOG = LoggerFactory.getLogger(ProvisionRunner.class);
    private final ConfigurableApplicationContext context;
    private final String url;
    private final String adminUser;
    private final String adminPassword;
    private final Path infra;
    private final boolean exit;
    private volatile RegisteredProvisioning.Report report;
    private volatile Exception failure;

    ProvisionRunner(ConfigurableApplicationContext context,
                    @Value("${spring.datasource.url}") String url,
                    @Value("${zubekobo.provision.admin-user:postgres}") String adminUser,
                    @Value("${admin}") String adminPassword,
                    @Value("${zubekobo.provision.infra:../../infra}") String infra,
                    @Value("${zubekobo.provision.exit:true}") boolean exit) {
        this.context = context;
        this.url = url;
        this.adminUser = adminUser;
        this.adminPassword = adminPassword.strip();
        this.infra = Path.of(infra);
        this.exit = exit;
    }

    @Override
    public void run(ApplicationArguments args) {
        try {
            report = RegisteredProvisioning.apply(url, adminUser, adminPassword, infra);
            LOG.info("Customer accounts provisioned: {} scripts run, {} already present, {} migrations applied",
                    report.scriptsRun(), report.scriptsSkipped(), report.migrationsApplied());
        } catch (Exception problem) {
            failure = problem;
            LOG.error("Customer account provisioning failed: {}", problem.getMessage());
        }
        if (exit) {
            int code = failure == null ? 0 : 1;
            System.exit(SpringApplication.exit(context, () -> code));
        }
    }

    RegisteredProvisioning.Report report() { return report; }

    Exception failure() { return failure; }
}
