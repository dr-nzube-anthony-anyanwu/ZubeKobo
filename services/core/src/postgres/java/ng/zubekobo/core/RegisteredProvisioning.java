package ng.zubekobo.core;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import org.flywaydb.core.Flyway;

/**
 * Privileged, repeatable setup for registered customers. Runs the same ordered role scripts and
 * separate Flyway histories that the disposable tests use. Never part of normal application startup.
 */
final class RegisteredProvisioning {
    record Report(int scriptsRun, int scriptsSkipped, int migrationsApplied) {}

    private sealed interface Step permits Script, Migrate {}
    private record Script(String file) implements Step {}
    private record Migrate(String schema) implements Step {}

    // Order matters: grants refer to objects created by the preceding migrations.
    private static final List<Step> STEPS = List.of(
            new Script("identity-roles.sql"), new Migrate("identity"),
            new Script("credential-roles.sql"), new Script("opening-role.sql"),
            new Script("finance-roles.sql"), new Migrate("finance"),
            new Script("staff-roles.sql"), new Script("staff-session-role.sql"), new Script("staff-auth-role.sql"),
            new Migrate("staff"),
            new Script("registration-roles.sql"), new Migrate("registration"),
            new Script("throttle-roles.sql"), new Migrate("throttle"),
            new Script("login-verifier-role.sql"), new Script("session-issuer-role.sql"),
            new Script("session-activity-grants.sql"), new Script("native-session-grants.sql"),
            new Script("signup-throttle-grants.sql"),
            new Script("verify-roles.sql"), new Migrate("verify"),
            new Script("payments-roles.sql"), new Script("bills-roles.sql"), new Script("savings-grants.sql"),
            new Script("statement-grants.sql"), new Script("account-number-grants.sql"), new Migrate("payments"),
            new Script("portal-roles.sql"), new Script("portal-payments-grants.sql"), new Migrate("portal"),
            new Script("customer-app-role.sql"), new Script("customer-app-grants.sql"),
            // Phase F: Command reads every other history, so it comes last.
            new Script("command-roles.sql"), new Migrate("command"), new Script("command-runtime-grants.sql"),
            // Phase I: transaction approval reads staff and identity, so it comes after Command.
            new Script("security-roles.sql"), new Migrate("security"), new Script("security-grants.sql"));

    private static final Pattern CREATES_ROLE = Pattern.compile("CREATE ROLE (\\w+)");

    private RegisteredProvisioning() {}

    static Report apply(String url, String user, String password, Path infra) throws IOException, SQLException {
        return apply(url, user, password, infra, java.util.Map.of());
    }

    /**
     * Upgrade fixtures stop chosen histories at an earlier version (for example finance at 4) to build
     * the previous release first. Every other history, and normal provisioning, goes to the latest.
     */
    static Report apply(String url, String user, String password, Path infra, java.util.Map<String, String> targets)
            throws IOException, SQLException {
        int run = 0, skipped = 0, applied = 0;
        try (Connection admin = DriverManager.getConnection(url, user, password)) {
            admin.setAutoCommit(true);
            if (!roleExists(admin, "zk_runtime")) {
                throw new IllegalStateException("The runtime role must exist before customer setup");
            }
            for (Step step : STEPS) {
                switch (step) {
                    case Script s -> {
                        String sql = Files.readString(infra.resolve(s.file()));
                        if (alreadyApplied(admin, sql)) {
                            skipped++;
                        } else {
                            try (var statement = admin.createStatement()) {
                                statement.execute(sql);
                            }
                            run++;
                        }
                    }
                    case Migrate m -> {
                        var flyway = Flyway.configure().dataSource(url, user, password)
                                .initSql("SET ROLE zk_" + m.schema() + "_owner").defaultSchema(m.schema())
                                .createSchemas(false).locations("classpath:db/" + m.schema())
                                .cleanDisabled(true).target(targets.getOrDefault(m.schema(), "latest")).load();
                        applied += flyway.migrate().migrationsExecuted;
                        flyway.validate();
                    }
                }
            }
        }
        return new Report(run, skipped, applied);
    }

    // A script that creates roles ran before if any of those roles exists. Grant-only scripts are
    // idempotent in PostgreSQL and always run.
    private static boolean alreadyApplied(Connection admin, String sql) throws SQLException {
        var roles = new ArrayList<String>();
        var match = CREATES_ROLE.matcher(sql);
        while (match.find()) roles.add(match.group(1));
        for (String role : roles) {
            if (roleExists(admin, role)) return true;
        }
        return false;
    }

    private static boolean roleExists(Connection admin, String role) throws SQLException {
        try (var query = admin.prepareStatement("SELECT 1 FROM pg_roles WHERE rolname=?")) {
            query.setString(1, role);
            try (var rows = query.executeQuery()) {
                return rows.next();
            }
        }
    }
}
