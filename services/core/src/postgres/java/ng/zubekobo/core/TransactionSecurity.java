package ng.zubekobo.core;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import com.webauthn4j.WebAuthnManager;
import com.webauthn4j.converter.AttestedCredentialDataConverter;
import com.webauthn4j.converter.util.ObjectConverter;
import com.webauthn4j.credential.CredentialRecordImpl;
import com.webauthn4j.data.AuthenticationParameters;
import com.webauthn4j.data.PublicKeyCredentialParameters;
import com.webauthn4j.data.PublicKeyCredentialType;
import com.webauthn4j.data.RegistrationParameters;
import com.webauthn4j.data.attestation.statement.COSEAlgorithmIdentifier;
import com.webauthn4j.data.attestation.statement.NoneAttestationStatement;
import com.webauthn4j.data.client.Origin;
import com.webauthn4j.data.client.challenge.DefaultChallenge;
import com.webauthn4j.server.ServerProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Phase I: transaction approval. Every customer action that moves money or creates an obligation calls
 * {@link #approve} with exactly one fresh proof for that request: a six-digit PIN or a passkey assertion
 * whose challenge is bound to this action. There is no "verified for five minutes" state. Attempts are
 * reserved in PostgreSQL before verification, so failures are recorded even when the payment later
 * rolls back and parallel guesses cannot dodge the lock. A PIN never raises a limit: limits, funds and
 * tiers are still checked by the payment functions that execute the action.
 *
 * PINs are hashed with Argon2id (OWASP: 19 MiB, 2 iterations, parallelism 1) over an HMAC-SHA-256 of the
 * PIN with a pepper kept outside PostgreSQL (zubekobo.security.pin-pepper, versioned). Without a pepper,
 * PIN setup and PIN approvals fail closed. Nothing here logs a PIN, verifier, challenge or assertion.
 */
final class TransactionSecurity {
    enum Operation { TRANSFER, BILL, SAVINGS_DEPOSIT, SAVINGS_WITHDRAWAL, LOAN_ACCEPT, LOAN_REPAY, RECIPIENT_SAVE, UNFREEZE, PIN_CHANGE, PASSKEY_ADD }

    /** A refusal with a stable code; extra fields are safe to show the customer. */
    static final class Refused extends RuntimeException {
        final int status;
        final String code;
        final Map<String, Object> extra;
        Refused(int status, String code, Map<String, Object> extra) {
            super(code, null, false, false);
            this.status = status;
            this.code = code;
            this.extra = extra;
        }
        Refused(int status, String code) { this(status, code, Map.of()); }
    }

    record Status(boolean pinSet, int credentialVersion, Instant frozenAt, Instant lockedUntil, int failures,
                  boolean fresh, boolean resetAllowed, String recovery, int passkeys) {}

    private static final Pattern PIN = Pattern.compile("[0-9]{6}");
    private static final Set<String> COMMON = Set.of("123123", "112233", "111222", "121212", "123321", "654321",
            "696969", "159753", "147258", "789456", "102030", "000111", "101010", "010101", "131313", "202020");
    private static final Argon2PasswordEncoder ARGON2 = new Argon2PasswordEncoder(16, 32, 1, 19456, 2);
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final ObjectConverter CONVERTER = new ObjectConverter();
    private static final WebAuthnManager WEBAUTHN = WebAuthnManager.createNonStrictWebAuthnManager(CONVERTER);
    private static final List<PublicKeyCredentialParameters> ALGORITHMS = List.of(
            new PublicKeyCredentialParameters(PublicKeyCredentialType.PUBLIC_KEY, COSEAlgorithmIdentifier.ES256),
            new PublicKeyCredentialParameters(PublicKeyCredentialType.PUBLIC_KEY, COSEAlgorithmIdentifier.RS256));
    static final String RP_ID = "localhost";

    private final JdbcTemplate sql;
    private final byte[] pepper;
    private final short pepperVersion;

    TransactionSecurity(JdbcTemplate sql, String pepperBase64, int pepperVersion) {
        this.sql = sql;
        byte[] key = null;
        if (pepperBase64 != null && !pepperBase64.isBlank()) {
            key = Base64.getDecoder().decode(pepperBase64.strip());
            if (key.length < 32) throw new IllegalStateException("The PIN pepper must be at least 32 bytes");
        }
        this.pepper = key;
        this.pepperVersion = (short) pepperVersion;
    }

    boolean available() { return pepper != null; }

    // ---- state ---------------------------------------------------------------------------------------

    Status status(String token) {
        return sql.queryForObject("SELECT * FROM security.status(?)", (r, n) -> new Status(r.getBoolean("r_pin"),
                r.getInt("r_version"), instant(r.getTimestamp("r_frozen")), instant(r.getTimestamp("r_locked_until")),
                r.getInt("r_failures"), r.getBoolean("r_fresh"), r.getBoolean("r_reset_allowed"), r.getString("r_recovery"),
                r.getInt("r_passkeys")), SessionStore.digest(token));
    }

    private static Instant instant(java.sql.Timestamp t) {
        if (t == null) return null;
        return t.getTime() > 253_000_000_000_000L ? Instant.MAX : t.toInstant();
    }

    void reauthenticated(String token) {
        sql.queryForObject("SELECT security.reauthenticated(?)::text", String.class, SessionStore.digest(token));
    }

    // ---- PIN -----------------------------------------------------------------------------------------

    /** Six ASCII digits that are not a repeat, a run, a short pattern or a common choice. */
    static String screen(String pin) {
        if (pin == null || !PIN.matcher(pin).matches()) throw new Refused(422, "PIN_INVALID", Map.of("reason", "SIX_DIGITS"));
        boolean same = pin.chars().distinct().count() == 1;
        boolean up = true, down = true;
        for (int i = 1; i < 6; i++) {
            up &= pin.charAt(i) == pin.charAt(i - 1) + 1;
            down &= pin.charAt(i) == pin.charAt(i - 1) - 1;
        }
        boolean pairs = pin.substring(0, 2).repeat(3).equals(pin);
        boolean triples = pin.substring(0, 3).repeat(2).equals(pin);
        if (same || up || down || pairs || triples || COMMON.contains(pin)) {
            throw new Refused(422, "PIN_INVALID", Map.of("reason", "TOO_SIMPLE"));
        }
        return pin;
    }

    private byte[] peppered(String pin) {
        if (pepper == null) throw new Refused(503, "SECURITY_UNAVAILABLE");
        try {
            var mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(pepper, "HmacSHA256"));
            return mac.doFinal(("zubekobo-pin/v1\n" + pin).getBytes(StandardCharsets.US_ASCII));
        } catch (java.security.GeneralSecurityException e) {
            throw new IllegalStateException("HMAC unavailable", e);
        }
    }

    private String hash(String pin) {
        String keyed = Base64.getEncoder().encodeToString(peppered(pin));
        return PasswordWork.run(() -> ARGON2.encode(keyed));
    }

    private boolean matches(String pin, String verifier, short version) {
        if (version != pepperVersion) return false; // an old pepper needs a supervised reset
        String keyed = Base64.getEncoder().encodeToString(peppered(pin));
        return PasswordWork.run(() -> ARGON2.matches(keyed, verifier));
    }

    /** Create (or, after an approved recovery, replace) the PIN. Needs a fresh password check. */
    void setPin(String token, String pin) {
        screen(pin);
        if (!available()) throw new Refused(503, "SECURITY_UNAVAILABLE");
        var status = status(token);
        if (!status.fresh()) throw new Refused(403, "REAUTH_REQUIRED");
        String verifier = hash(pin);
        sql.queryForObject("SELECT security.set_pin(?,?,?,?)", Integer.class, SessionStore.digest(token), verifier,
                pepperVersion, status.resetAllowed() ? "RESET" : "SETUP");
    }

    void changePin(String token, String current, String next) {
        screen(next);
        if (!status(token).fresh()) throw new Refused(403, "REAUTH_REQUIRED");
        approve(token, null, Operation.PIN_CHANGE, "pin", Map.of("pin", current == null ? "" : current));
        sql.queryForObject("SELECT security.set_pin(?,?,?,?)", Integer.class, SessionStore.digest(token), hash(next),
                pepperVersion, "CHANGE");
    }

    // ---- approval ------------------------------------------------------------------------------------

    /** The proof fields a request may carry: exactly one of pin or passkey. */
    static Map<String, Object> proof(JsonNode data) {
        boolean pin = data.has("pin"), passkey = data.has("passkey");
        if (pin && passkey) throw new CustomerApi.Malformed();
        if (pin) {
            if (!data.get("pin").isString()) throw new CustomerApi.Malformed();
            return Map.of("pin", data.get("pin").asString());
        }
        if (passkey) {
            if (!data.get("passkey").isObject()) throw new CustomerApi.Malformed();
            return Map.of("passkey", data.get("passkey"));
        }
        return Map.of();
    }

    static String binding(Operation operation, String subject) {
        try {
            var digest = MessageDigest.getInstance("SHA-256")
                    .digest((operation.name() + "\n" + subject).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /**
     * Approves exactly this request or throws {@link Refused}. Order: frozen (except unfreezing), set-up
     * required, proof present, attempt reserved (locked?), proof verified, result recorded.
     */
    String approve(String token, String origin, Operation operation, String subject, Map<String, Object> proof) {
        var status = status(token);
        if (status.frozenAt() != null && operation != Operation.UNFREEZE) throw new Refused(423, "FROZEN");
        // A lock covers every method: checked before anything about the proof.
        if (status.lockedUntil() != null) {
            throw locked(status.lockedUntil() == Instant.MAX ? null : java.sql.Timestamp.from(status.lockedUntil()));
        }
        boolean usePin = proof.containsKey("pin"), usePasskey = proof.containsKey("passkey");
        if (!status.pinSet() && status.passkeys() == 0) {
            throw new Refused(428, "PIN_SETUP_REQUIRED", Map.of("resetAllowed", status.resetAllowed()));
        }
        if (!usePin && !usePasskey) throw new Refused(403, "APPROVAL_REQUIRED", Map.of("methods", methods(status)));
        if (usePin && !status.pinSet()) throw new Refused(428, "PIN_SETUP_REQUIRED", Map.of("resetAllowed", status.resetAllowed()));
        if (usePasskey && status.passkeys() == 0) throw new Refused(403, "APPROVAL_REQUIRED", Map.of("methods", methods(status)));
        if (usePin && !available()) throw new Refused(503, "SECURITY_UNAVAILABLE");
        if (usePin) {
            // M6: take a hashing slot first (waiting a few seconds at most) and hold it for the whole
            // approval. A busy server is refused before an attempt is recorded, so it never counts as a
            // wrong PIN and can never lock out a customer who typed the right one.
            return PasswordWork.hold(PIN_WAIT, () -> attempt(token, origin, operation, subject, proof, true));
        }
        return attempt(token, origin, operation, subject, proof, false);
    }

    private static final java.time.Duration PIN_WAIT = java.time.Duration.ofSeconds(3);

    private String attempt(String token, String origin, Operation operation, String subject, Map<String, Object> proof,
                           boolean usePin) {
        byte[] digest = SessionStore.digest(token);
        var attempt = sql.queryForMap("SELECT * FROM security.begin_attempt(?,?)", digest, usePin ? "PIN" : "PASSKEY");
        if (attempt.get("r_attempt") == null) throw locked((java.sql.Timestamp) attempt.get("r_locked_until"));
        boolean ok;
        try {
            ok = usePin ? verifyPin(token, (String) proof.get("pin"))
                    : verifyPasskey(token, digest, binding(operation, subject), (JsonNode) proof.get("passkey"), origin);
        } catch (RuntimeException failure) {
            // Count it, then report: an unverifiable proof is a failed attempt, never a pass. (A busy server
            // cannot reach here for a PIN: the slot is already held.)
            finish(digest, (UUID) attempt.get("r_attempt"), false);
            throw new Refused(403, usePin ? "INVALID_PIN" : "INVALID_PASSKEY");
        }
        var result = finish(digest, (UUID) attempt.get("r_attempt"), ok);
        if (!ok) {
            if (result.get("r_locked_until") != null) throw locked((java.sql.Timestamp) result.get("r_locked_until"));
            int failures = ((Number) result.get("r_failures")).intValue();
            var extra = new LinkedHashMap<String, Object>();
            extra.put("attemptsRemaining", Math.max(0, 5 - failures));
            extra.put("warning", failures >= 3);
            throw new Refused(403, usePin ? "INVALID_PIN" : "INVALID_PASSKEY", extra);
        }
        return usePin ? "PIN" : "PASSKEY";
    }

    private static List<String> methods(Status status) {
        var methods = new ArrayList<String>();
        if (status.pinSet()) methods.add("PIN");
        if (status.passkeys() > 0) methods.add("PASSKEY");
        return methods;
    }

    private Map<String, Object> finish(byte[] digest, UUID attempt, boolean ok) {
        return sql.queryForMap("SELECT * FROM security.finish_attempt(?,?,?)", digest, attempt, ok);
    }

    private static Refused locked(java.sql.Timestamp until) {
        var extra = new LinkedHashMap<String, Object>();
        boolean review = until == null || until.getTime() > 253_000_000_000_000L;
        extra.put("recoveryRequired", review);
        if (!review) extra.put("retryAt", until.toInstant());
        return new Refused(423, "TEMPORARILY_LOCKED", extra);
    }

    private boolean verifyPin(String token, String pin) {
        if (pin == null || !PIN.matcher(pin).matches()) return false;
        var rows = sql.queryForList("SELECT * FROM security.pin_material(?)", SessionStore.digest(token));
        if (rows.isEmpty()) return false;
        return matches(pin, (String) rows.getFirst().get("r_verifier"), ((Number) rows.getFirst().get("r_pepper")).shortValue());
    }

    /** Records an observation for ZubeKobo Shield. Observation only: never refuses anything. */
    List<String> observe(String token, Operation operation, long amountKobo, String target) {
        try {
            String hashed = target == null ? null : binding(operation, "target:" + target);
            String reasons = sql.queryForObject("SELECT array_to_string(security.observe(?,?,?,?), ' ')", String.class,
                    SessionStore.digest(token), operation.name(), amountKobo, hashed);
            return reasons == null || reasons.isBlank() ? List.of() : List.of(reasons.split(" "));
        } catch (RuntimeException failure) {
            // Observation is best effort and never affects the approved action. No values are logged.
            org.slf4j.LoggerFactory.getLogger(TransactionSecurity.class).warn("Shield observation was not recorded ({})",
                    failure.getClass().getSimpleName());
            return List.of();
        }
    }

    // ---- passkeys (WebAuthn) -------------------------------------------------------------------------

    private static String b64(byte[] bytes) { return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes); }

    private static byte[] unb64(String text) { return Base64.getUrlDecoder().decode(text); }

    private static byte[] userHandle(String username) {
        try {
            byte[] full = MessageDigest.getInstance("SHA-256").digest(("zubekobo-user\n" + username).getBytes(StandardCharsets.UTF_8));
            return java.util.Arrays.copyOf(full, 16);
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String rpOrigin(String origin) {
        if (!origin.startsWith("http://localhost:") && !origin.startsWith("https://")) {
            throw new Refused(409, "PASSKEY_UNAVAILABLE", Map.of("hint", "Open ZubeKobo at http://localhost:8080 to use passkeys."));
        }
        return origin;
    }

    /** Registration options. Needs a fresh password check and a PIN approval in the same request. */
    Map<String, Object> registrationOptions(String token, String origin, String username, String displayName, Map<String, Object> proof) {
        rpOrigin(origin);
        if (!status(token).fresh()) throw new Refused(403, "REAUTH_REQUIRED");
        if (!proof.containsKey("pin")) throw new Refused(403, "APPROVAL_REQUIRED", Map.of("methods", List.of("PIN")));
        approve(token, origin, Operation.PASSKEY_ADD, "register", proof);
        byte[] challenge = new byte[32];
        RANDOM.nextBytes(challenge);
        UUID id = sql.queryForObject("SELECT security.new_challenge(?,?,?,?)", UUID.class, SessionStore.digest(token),
                "REGISTER", binding(Operation.PASSKEY_ADD, "register"), challenge);
        var exclude = new ArrayList<Map<String, Object>>();
        for (var row : sql.queryForList("SELECT r_credential FROM security.passkeys(?)", SessionStore.digest(token))) {
            exclude.add(Map.of("type", "public-key", "id", b64((byte[]) row.get("r_credential"))));
        }
        var options = new LinkedHashMap<String, Object>();
        options.put("challengeId", id);
        options.put("challenge", b64(challenge));
        options.put("rp", Map.of("id", RP_ID, "name", "ZubeKobo (simulation)"));
        options.put("user", Map.of("id", b64(userHandle(username)), "name", username, "displayName", displayName));
        options.put("pubKeyCredParams", List.of(Map.of("type", "public-key", "alg", -7), Map.of("type", "public-key", "alg", -257)));
        options.put("authenticatorSelection", Map.of("residentKey", "preferred", "userVerification", "required"));
        options.put("excludeCredentials", exclude);
        options.put("attestation", "none");
        options.put("timeout", 120000);
        return options;
    }

    UUID register(String token, String origin, UUID challengeId, String label, JsonNode credential) {
        rpOrigin(origin);
        if (label == null || label.isBlank() || label.length() > 40 || label.chars().anyMatch(Character::isISOControl)) {
            throw new CustomerApi.Malformed();
        }
        byte[] challenge = take(token, challengeId, "REGISTER", binding(Operation.PASSKEY_ADD, "register"));
        try {
            var server = new ServerProperty(Origin.create(origin), RP_ID, new DefaultChallenge(challenge));
            var data = WEBAUTHN.verifyRegistrationResponseJSON(JSON.writeValueAsString(credential),
                    new RegistrationParameters(server, ALGORITHMS, true, true));
            var authenticator = data.getAttestationObject().getAuthenticatorData();
            if (!authenticator.isFlagUV() || !authenticator.isFlagUP()) throw new Refused(403, "INVALID_PASSKEY");
            var attested = authenticator.getAttestedCredentialData();
            byte[] record = new AttestedCredentialDataConverter(CONVERTER).convert(attested);
            return sql.queryForObject("SELECT security.add_passkey(?,?,?,?,?)", UUID.class, SessionStore.digest(token),
                    attested.getCredentialId(), record, authenticator.getSignCount(), label.strip());
        } catch (Refused refused) {
            throw refused;
        } catch (org.springframework.dao.DataAccessException database) {
            throw database;
        } catch (RuntimeException invalid) {
            throw new Refused(403, "INVALID_PASSKEY");
        }
    }

    /** Assertion options bound to one action. The confirm request must name the same action. */
    Map<String, Object> approvalOptions(String token, String origin, Operation operation, String subject) {
        rpOrigin(origin);
        var status = status(token);
        if (status.frozenAt() != null && operation != Operation.UNFREEZE) throw new Refused(423, "FROZEN");
        if (status.passkeys() == 0) throw new Refused(409, "PASSKEY_UNAVAILABLE");
        byte[] challenge = new byte[32];
        RANDOM.nextBytes(challenge);
        UUID id = sql.queryForObject("SELECT security.new_challenge(?,?,?,?)", UUID.class, SessionStore.digest(token),
                "APPROVE", binding(operation, subject), challenge);
        var allow = new ArrayList<Map<String, Object>>();
        for (var row : sql.queryForList("SELECT r_credential FROM security.passkeys(?)", SessionStore.digest(token))) {
            allow.add(Map.of("type", "public-key", "id", b64((byte[]) row.get("r_credential"))));
        }
        var options = new LinkedHashMap<String, Object>();
        options.put("challengeId", id);
        options.put("challenge", b64(challenge));
        options.put("rpId", RP_ID);
        options.put("allowCredentials", allow);
        options.put("userVerification", "required");
        options.put("timeout", 120000);
        return options;
    }

    private byte[] take(String token, UUID challengeId, String purpose, String binding) {
        var rows = sql.queryForList("SELECT security.take_challenge(?,?,?,?) AS c", SessionStore.digest(token), challengeId, purpose, binding);
        byte[] challenge = rows.isEmpty() ? null : (byte[]) rows.getFirst().get("c");
        if (challenge == null) throw new Refused(403, "INVALID_PASSKEY");
        return challenge;
    }

    // Verifies a passkey assertion for this exact action. Any problem is a failed attempt.
    private boolean verifyPasskey(String token, byte[] digest, String binding, JsonNode passkey, String origin) {
        if (origin == null || !passkey.has("challengeId") || !passkey.has("credential") || !passkey.get("credential").isObject()) return false;
        UUID challengeId = UUID.fromString(passkey.get("challengeId").asString());
        JsonNode credential = passkey.get("credential");
        byte[] challenge = take(token, challengeId, "APPROVE", binding);
        byte[] credentialId = unb64(credential.get("rawId").asString());
        var rows = sql.queryForList("SELECT * FROM security.passkey_record(?,?)", digest, credentialId);
        if (rows.isEmpty()) return false;
        var row = rows.getFirst();
        var attested = new AttestedCredentialDataConverter(CONVERTER).convert((byte[]) row.get("r_record"));
        var record = new CredentialRecordImpl(new NoneAttestationStatement(), null, null, null,
                ((Number) row.get("r_sign_count")).longValue(), attested, null, null, null, null);
        // webauthn4j requires the origin the browser signed in clientDataJSON to equal this request's origin.
        var server = new ServerProperty(Origin.create(rpOrigin(origin)), RP_ID, new DefaultChallenge(challenge));
        var data = WEBAUTHN.verifyAuthenticationResponseJSON(JSON.writeValueAsString(credential),
                new AuthenticationParameters(server, record, List.of(credentialId), true, true));
        var authenticator = data.getAuthenticatorData();
        if (authenticator == null || !authenticator.isFlagUV() || !authenticator.isFlagUP()) return false;
        sql.queryForObject("SELECT security.passkey_used(?,?,?)::text", String.class, digest, row.get("r_id"), authenticator.getSignCount());
        return true;
    }
}
