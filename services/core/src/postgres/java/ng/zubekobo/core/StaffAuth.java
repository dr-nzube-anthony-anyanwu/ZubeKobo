package ng.zubekobo.core;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.function.LongSupplier;
import java.util.regex.Pattern;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Staff sign-in in two stages: password, then a six-digit authenticator code or a one-use recovery code.
 * A session exists only after both. Every outcome is audited by the staff functions in PostgreSQL.
 */
final class StaffAuth {
    record Enrollment(String secret, String uri) {
        @Override public String toString() { return "Enrollment[redacted]"; }
    }
    record Session(String token, Instant absoluteUntil) {
        @Override public String toString() { return "StaffSession[redacted]"; }
    }
    record Me(String username, List<String> permissions, Instant idleUntil, Instant absoluteUntil,
              Instant freshUntil, boolean restricted) {}

    static final class Failed extends RuntimeException {}
    static final class Locked extends RuntimeException {
        final int seconds;
        Locked(int seconds) { this.seconds = seconds; }
    }

    static final Pattern USERNAME = Pattern.compile("[a-z0-9_]{3,32}");
    private static final Pattern RECOVERY = Pattern.compile("[a-z2-7]{4}-[a-z2-7]{4}-[a-z2-7]{4}");
    private static final String RECOVERY_ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
    private static final SecureRandom RANDOM = new SecureRandom();
    private final JdbcTemplate sql;
    private final LongSupplier epochSeconds;
    private final PasswordScreen screen = PasswordScreen.bundled();
    // Compared on unknown usernames so timing does not reveal which names exist.
    private final CustomerPassword fallback = CustomerPassword.hash(UUID.randomUUID().toString());

    StaffAuth(JdbcTemplate sql) {
        this(sql, () -> Instant.now().getEpochSecond());
    }

    StaffAuth(JdbcTemplate sql, LongSupplier epochSeconds) {
        this.sql = sql;
        this.epochSeconds = epochSeconds;
    }

    static String newToken() {
        byte[] raw = new byte[32];
        RANDOM.nextBytes(raw);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
    }

    // ---- enrollment ---------------------------------------------------------------------------------

    /** A new authenticator secret for an open invitation. Nothing is stored until enroll succeeds. */
    Enrollment startEnrollment(String invitation) {
        if (!Boolean.TRUE.equals(sql.queryForObject("SELECT staff.invitation_open(?)", Boolean.class,
                SessionStore.digest(invitation)))) throw new CustomerApi.NotFound();
        byte[] secret = Totp.newSecret();
        return new Enrollment(Totp.base32(secret), Totp.uri("ZubeKobo Command", "staff", secret));
    }

    /** Returns the ten recovery codes, shown once. */
    List<String> enroll(String invitation, String username, String password, String secretText, String code,
                        UUID trace) {
        if (!USERNAME.matcher(username).matches()) throw new IllegalArgumentException("Invalid username");
        byte[] secret;
        try {
            secret = Totp.fromBase32(secretText);
        } catch (IllegalArgumentException e) {
            throw new CustomerApi.Malformed();
        }
        if (secret.length != 20) throw new CustomerApi.Malformed();
        if (!Boolean.TRUE.equals(sql.queryForObject("SELECT staff.invitation_open(?)", Boolean.class,
                SessionStore.digest(invitation)))) throw new CustomerApi.NotFound();
        screen.check(username, username, password);
        long step = Totp.verify(secret, code, Totp.currentStep(epochSeconds.getAsLong()), 0);
        if (step < 0) throw new Failed();
        var hash = CustomerPassword.hash(password);
        var codes = new ArrayList<String>();
        var digests = recoveryCodes(codes);
        sql.execute((java.sql.Connection c) -> {
            try (var call = c.prepareStatement("SELECT staff.enroll(?,?,?,?,?,?,?)")) {
                call.setBytes(1, SessionStore.digest(invitation));
                call.setString(2, username);
                call.setString(3, hash.encoded());
                call.setBytes(4, secret);
                call.setLong(5, step);
                call.setArray(6, c.createArrayOf("bytea", digests));
                call.setObject(7, trace);
                call.execute();
            }
            return null;
        });
        return List.copyOf(codes);
    }

    private static byte[][] recoveryCodes(List<String> shown) {
        var digests = new byte[10][];
        for (int i = 0; i < 10; i++) {
            String recovery = recoveryCode();
            shown.add(recovery);
            digests[i] = recoveryDigest(recovery);
        }
        return digests;
    }

    /** A new key for a restricted recovery session. Nothing is stored until resetFactor succeeds. */
    Enrollment startFactorReset(String session) {
        var me = me(session);
        if (me == null) throw new CustomerApi.Unauthenticated();
        if (!me.restricted()) throw new CustomerApi.Forbidden();
        byte[] secret = Totp.newSecret();
        return new Enrollment(Totp.base32(secret), Totp.uri("ZubeKobo Command", me.username(), secret));
    }

    /** Replaces the authenticator after a recovery sign-in. Returns ten new recovery codes. */
    List<String> resetFactor(String session, String secretText, String code, UUID trace) {
        byte[] secret;
        try {
            secret = Totp.fromBase32(secretText);
        } catch (IllegalArgumentException e) {
            throw new CustomerApi.Malformed();
        }
        if (secret.length != 20) throw new CustomerApi.Malformed();
        var me = me(session);
        if (me == null) throw new CustomerApi.Unauthenticated();
        if (!me.restricted()) throw new CustomerApi.Forbidden();
        long step = Totp.verify(secret, code, Totp.currentStep(epochSeconds.getAsLong()), 0);
        if (step < 0) throw new Failed();
        var codes = new ArrayList<String>();
        var digests = recoveryCodes(codes);
        sql.execute((java.sql.Connection c) -> {
            try (var call = c.prepareStatement("SELECT staff.reset_factor(?,?,?,?,?)")) {
                call.setBytes(1, SessionStore.digest(session));
                call.setBytes(2, secret);
                call.setLong(3, step);
                call.setArray(4, c.createArrayOf("bytea", digests));
                call.setObject(5, trace);
                call.execute();
            }
            return null;
        });
        return List.copyOf(codes);
    }

    private static String recoveryCode() {
        var out = new StringBuilder();
        for (int i = 0; i < 12; i++) {
            if (i > 0 && i % 4 == 0) out.append('-');
            out.append(RECOVERY_ALPHABET.charAt(RANDOM.nextInt(RECOVERY_ALPHABET.length())));
        }
        return out.toString();
    }

    private static byte[] recoveryDigest(String code) {
        return SessionStore.digest("staff-recovery/v1:" + code);
    }

    // ---- sign-in ------------------------------------------------------------------------------------

    /** Password stage. Returns a raw challenge token for the MFA stage. */
    String password(String typedUsername, String password, UUID trace) {
        String username = typedUsername == null ? "" : typedUsername.strip().toLowerCase(Locale.ROOT);
        if (username.length() > 64) username = username.substring(0, 64);
        byte[] name = SessionStore.digest("staff-login/v1:" + username);
        Integer retry = sql.queryForObject("SELECT staff.login_retry_after(?)", Integer.class, name);
        if (retry != null && retry > 0) throw new Locked(retry);
        record Candidate(UUID actor, CustomerPassword hash) {}
        String lookup = username;
        var candidate = USERNAME.matcher(username).matches()
                ? sql.query("SELECT * FROM staff.login_candidate(?)", rows -> rows.next()
                        ? new Candidate(rows.getObject(1, UUID.class), CustomerPassword.restore(rows.getString(2)))
                        : new Candidate(null, fallback), lookup)
                : new Candidate(null, fallback);
        boolean matches = candidate.hash().matches(password);
        if (!matches || candidate.actor() == null) {
            sql.queryForList("SELECT staff.record_login_failure(?,?,?)", name, candidate.actor(), trace);
            throw new Failed();
        }
        String challenge = newToken();
        sql.queryForList("SELECT staff.begin_challenge(?,?)", candidate.actor(), SessionStore.digest(challenge));
        return challenge;
    }

    /** MFA stage. Exactly one of code and recoveryCode is given. */
    Session verify(String challenge, String code, String recoveryCode, UUID trace) {
        byte[] digest = SessionStore.digest(challenge);
        String session = newToken();
        try {
            if (recoveryCode != null) {
                String normalized = recoveryCode.strip().toLowerCase(Locale.ROOT);
                if (!RECOVERY.matcher(normalized).matches()) throw new Failed();
                return issue(digest, null, recoveryDigest(normalized), session, trace);
            }
            var material = material(digest, null);
            if (material == null) throw new CustomerApi.Unauthenticated();
            long step = Totp.verify(material.secret(), code, Totp.currentStep(epochSeconds.getAsLong()), material.lastStep());
            if (step < 0) throw new Failed();
            return issue(digest, step, null, session, trace);
        } catch (Failed failure) {
            sql.queryForList("SELECT staff.challenge_failed(?,?)", digest, trace);
            throw failure;
        }
    }

    private Session issue(byte[] challenge, Long step, byte[] code, String session, UUID trace) {
        try {
            var until = sql.queryForObject("SELECT * FROM staff.complete_challenge(?,?,?,?,?)",
                    (row, n) -> row.getTimestamp("r_absolute_until").toInstant(),
                    challenge, step, code, SessionStore.digest(session), trace);
            return new Session(session, until);
        } catch (DataAccessException failure) {
            if (zkAuth(failure)) throw new Failed();
            throw failure;
        }
    }

    private record Material(byte[] secret, long lastStep) {}

    private Material material(byte[] challenge, byte[] session) {
        var rows = sql.query("SELECT * FROM staff.totp_material(?,?)",
                (row, n) -> new Material(row.getBytes("r_secret"), row.getLong("r_last_step")), challenge, session);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /** Fresh code for a sensitive action. Five wrong codes in fifteen minutes end the session. */
    Instant stepUp(String session, String code, UUID trace) {
        byte[] digest = SessionStore.digest(session);
        var material = material(null, digest);
        if (material == null) throw new CustomerApi.Unauthenticated();
        long step = Totp.verify(material.secret(), code, Totp.currentStep(epochSeconds.getAsLong()), material.lastStep());
        if (step < 0 || !Boolean.TRUE.equals(sql.queryForObject("SELECT staff.step_up(?,?,?)", Boolean.class,
                digest, step, trace))) {
            if (step < 0) sql.queryForList("SELECT staff.step_up_failed(?,?)", digest, trace);
            Integer failures = sql.queryForObject("SELECT staff.step_up_failures(?)", Integer.class, digest);
            if (failures != null && failures >= 5) logout(session, trace);
            throw new Failed();
        }
        return Instant.ofEpochSecond(epochSeconds.getAsLong()).plusSeconds(300);
    }

    void logout(String session, UUID trace) {
        sql.queryForList("SELECT staff.logout(?,?)", SessionStore.digest(session), trace);
    }

    Me me(String session) {
        var rows = sql.query("SELECT * FROM staff.whoami(?)", (row, n) -> {
            var permissions = List.of((String[]) row.getArray("r_permissions").getArray());
            Instant issued = row.getTimestamp("r_issued_at").toInstant();
            Instant seen = row.getTimestamp("r_last_seen_at").toInstant();
            return new Me(row.getString("r_username"), permissions, seen.plusSeconds(600), issued.plusSeconds(4 * 3600),
                    row.getTimestamp("r_step_up_until").toInstant(), row.getBoolean("r_restricted"));
        }, SessionStore.digest(session));
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /**
     * ALLOWED, DENIED, STEP_UP_REQUIRED, FACTOR_RESET_REQUIRED or UNAUTHENTICATED. Committed, so denials
     * stay audited.
     */
    String authorize(String session, String permission, boolean fresh, UUID trace, String target) {
        if (session == null) return "UNAUTHENTICATED";
        return sql.queryForObject("SELECT staff.authorize(?,?,?,?,?)", String.class,
                SessionStore.digest(session), permission, fresh, trace, target);
    }

    static boolean zkAuth(Throwable error) {
        for (Throwable t = error; t != null; t = t.getCause()) {
            if (t instanceof java.sql.SQLException s && "ZKAUT".equals(s.getSQLState())) return true;
        }
        return false;
    }
}
