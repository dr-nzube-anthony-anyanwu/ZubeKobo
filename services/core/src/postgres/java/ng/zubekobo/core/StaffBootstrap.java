package ng.zubekobo.core;

import java.security.SecureRandom;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.Base64;
import java.util.Set;
import java.util.UUID;

/**
 * Local, privileged staff administration. There is no HTTP route for any of this: it runs only with the
 * database administrator credential through the provision profile. The first owner gets read-only
 * permissions. Every change is audited and advances the grant version, which ends that person's sessions.
 */
final class StaffBootstrap {
    static final Set<String> OWNER_PERMISSIONS = Set.of("OVERVIEW_READ", "AUDIT_READ");
    static final Set<String> PERMISSIONS = Set.of("OVERVIEW_READ", "AUDIT_READ", "VERIFY_REVIEW", "SECURITY_REVIEW");
    private static final SecureRandom RANDOM = new SecureRandom();

    /** The raw invitation token. Shown once, written only to the ignored secrets folder. */
    record Invitation(String token) {
        @Override public String toString() { return "Invitation[redacted]"; }
    }

    static final class Refused extends RuntimeException {
        Refused(String message) { super(message); }
    }

    private StaffBootstrap() {}

    /** Creates the pending owner and the first invitation. Refuses if a bootstrap ever ran. */
    static Invitation bootstrap(String url, String user, String password) throws SQLException {
        try (Connection c = owner(url, user, password)) {
            c.setAutoCommit(false);
            try (var lock = c.createStatement()) {
                lock.execute("LOCK TABLE staff.bootstrap IN EXCLUSIVE MODE");
            }
            try (var rows = c.createStatement().executeQuery("SELECT count(*) FROM staff.bootstrap")) {
                rows.next();
                if (rows.getLong(1) > 0) {
                    c.rollback();
                    throw new Refused("A Command owner was already bootstrapped. Use reissue instead.");
                }
            }
            UUID actor = UUID.randomUUID();
            update(c, "INSERT INTO staff.principal(id) VALUES (?)", actor);
            update(c, "INSERT INTO staff.bootstrap(id, actor_id) VALUES (1, ?)", actor);
            for (String permission : OWNER_PERMISSIONS.stream().sorted().toList()) {
                update(c, "INSERT INTO staff.permission(actor_id, permission) VALUES (?, ?)", actor, permission);
                audit(c, actor, "GRANT", permission);
            }
            var invitation = invite(c, actor);
            c.commit();
            return invitation;
        }
    }

    /** A fresh invitation while the owner is still pending. Earlier links stop working. */
    static Invitation reissue(String url, String user, String password) throws SQLException {
        try (Connection c = owner(url, user, password)) {
            c.setAutoCommit(false);
            UUID actor = pendingOwner(c);
            update(c, "UPDATE staff.invitation SET withdrawn_at = statement_timestamp() "
                    + "WHERE actor_id = ? AND used_at IS NULL AND withdrawn_at IS NULL", actor);
            var invitation = invite(c, actor);
            c.commit();
            return invitation;
        }
    }

    static void grant(String url, String user, String password, String permission) throws SQLException {
        change(url, user, password, permission, true);
    }

    static void revoke(String url, String user, String password, String permission) throws SQLException {
        change(url, user, password, permission, false);
    }

    private static void change(String url, String user, String password, String permission, boolean grant)
            throws SQLException {
        if (!PERMISSIONS.contains(permission)) throw new Refused("Unknown permission");
        try (Connection c = owner(url, user, password)) {
            c.setAutoCommit(false);
            UUID actor = bootstrapped(c);
            int changed = grant
                    ? update(c, "INSERT INTO staff.permission(actor_id, permission) VALUES (?, ?) "
                            + "ON CONFLICT (actor_id, permission) WHERE revoked_at IS NULL DO NOTHING", actor, permission)
                    : update(c, "UPDATE staff.permission SET revoked_at = statement_timestamp() "
                            + "WHERE actor_id = ? AND permission = ? AND revoked_at IS NULL", actor, permission);
            if (changed > 0) audit(c, actor, grant ? "GRANT" : "REVOKE", permission);
            c.commit();
        }
    }

    private static Connection owner(String url, String user, String password) throws SQLException {
        Connection c = DriverManager.getConnection(url, user, password);
        try (var role = c.createStatement()) {
            role.execute("SET ROLE zk_staff_owner");
        } catch (SQLException e) {
            c.close();
            throw e;
        }
        return c;
    }

    private static UUID bootstrapped(Connection c) throws SQLException {
        try (var rows = c.createStatement().executeQuery("SELECT actor_id FROM staff.bootstrap WHERE id = 1")) {
            if (!rows.next()) throw new Refused("No Command owner yet. Run the bootstrap first.");
            return rows.getObject(1, UUID.class);
        }
    }

    private static UUID pendingOwner(Connection c) throws SQLException {
        UUID actor = bootstrapped(c);
        try (var query = c.prepareStatement("SELECT status FROM staff.principal WHERE id = ? FOR UPDATE")) {
            query.setObject(1, actor);
            try (var rows = query.executeQuery()) {
                rows.next();
                if (!"PENDING".equals(rows.getString(1))) throw new Refused("The owner already enrolled.");
            }
        }
        return actor;
    }

    private static Invitation invite(Connection c, UUID actor) throws SQLException {
        byte[] raw = new byte[32];
        RANDOM.nextBytes(raw);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        update(c, "INSERT INTO staff.invitation(token_hash, actor_id, expires_at) "
                + "VALUES (?, ?, statement_timestamp() + interval '24 hours')", SessionStore.digest(token), actor);
        return new Invitation(token);
    }

    private static void audit(Connection c, UUID actor, String operation, String permission) throws SQLException {
        update(c, "SELECT staff.append_audit(?, gen_random_uuid(), ?, ?, 'STAFF_PERMISSION', 'SUCCEEDED', "
                + "'LOCAL_ADMIN', NULL)", actor, operation, permission);
    }

    private static int update(Connection c, String sql, Object... values) throws SQLException {
        try (var statement = c.prepareStatement(sql)) {
            for (int i = 0; i < values.length; i++) statement.setObject(i + 1, values[i]);
            if (statement.execute()) return 1;
            return statement.getUpdateCount();
        }
    }
}
