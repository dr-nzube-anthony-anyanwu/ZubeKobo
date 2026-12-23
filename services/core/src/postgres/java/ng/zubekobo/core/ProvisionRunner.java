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
    private final String staffAction;
    private final String permission;
    private final String commandUrl;
    private final Path secrets;
    private volatile RegisteredProvisioning.Report report;
    private volatile Exception failure;

    ProvisionRunner(ConfigurableApplicationContext context,
                    @Value("${spring.datasource.url}") String url,
                    @Value("${zubekobo.provision.admin-user:postgres}") String adminUser,
                    @Value("${admin}") String adminPassword,
                    @Value("${zubekobo.provision.infra:../../infra}") String infra,
                    @Value("${zubekobo.provision.exit:true}") boolean exit,
                    @Value("${zubekobo.provision.staff:none}") String staffAction,
                    @Value("${zubekobo.provision.permission:}") String permission,
                    @Value("${zubekobo.provision.command-url:http://127.0.0.1:8080/command.html}") String commandUrl,
                    @Value("${zubekobo.provision.secrets:}") String secrets) {
        this.context = context;
        this.url = url;
        this.adminUser = adminUser;
        this.adminPassword = adminPassword.strip();
        this.infra = Path.of(infra);
        this.exit = exit;
        this.staffAction = staffAction;
        this.permission = permission;
        this.commandUrl = commandUrl;
        this.secrets = secrets.isBlank() ? this.infra.resolve(".secrets") : Path.of(secrets);
    }

    @Override
    public void run(ApplicationArguments args) {
        try {
            report = RegisteredProvisioning.apply(url, adminUser, adminPassword, infra);
            LOG.info("Customer accounts provisioned: {} scripts run, {} already present, {} migrations applied",
                    report.scriptsRun(), report.scriptsSkipped(), report.migrationsApplied());
            try {
                staff();
            } catch (StaffBootstrap.Refused refused) {
                failure = refused;
                LOG.error("Command staff step refused, nothing changed: {}", refused.getMessage());
            }
        } catch (Exception problem) {
            failure = problem;
            LOG.error("Customer account provisioning failed: {}", problem.getMessage());
        }
        if (exit) {
            int code = failure == null ? 0 : 1;
            System.exit(SpringApplication.exit(context, () -> code));
        }
    }

    /**
     * Optional staff administration after provisioning. The enrollment link is written only to the
     * ignored secrets folder, never to the log, and is shown to nobody else.
     */
    private void staff() throws Exception {
        switch (staffAction) {
            case "none" -> { }
            case "bootstrap" -> writeInvitation(StaffBootstrap.bootstrap(url, adminUser, adminPassword));
            case "reissue" -> writeInvitation(StaffBootstrap.reissue(url, adminUser, adminPassword));
            case "grant" -> {
                StaffBootstrap.grant(url, adminUser, adminPassword, permission);
                LOG.info("Granted {} to the Command owner. Their current session has ended.", permission);
            }
            case "revoke" -> {
                StaffBootstrap.revoke(url, adminUser, adminPassword, permission);
                LOG.info("Revoked {} from the Command owner. Their current session has ended.", permission);
            }
            default -> throw new IllegalArgumentException("Unknown staff action");
        }
    }

    private void writeInvitation(StaffBootstrap.Invitation invitation) throws java.io.IOException {
        java.nio.file.Files.createDirectories(secrets);
        Path file = secrets.resolve("command-enrollment.url");
        java.nio.file.Files.writeString(file, commandUrl + "#enroll=" + invitation.token() + System.lineSeparator());
        LOG.info("Command owner invitation written to {} (valid 24 hours, single use)", file.toAbsolutePath().normalize());
    }

    RegisteredProvisioning.Report report() { return report; }

    Exception failure() { return failure; }
}
