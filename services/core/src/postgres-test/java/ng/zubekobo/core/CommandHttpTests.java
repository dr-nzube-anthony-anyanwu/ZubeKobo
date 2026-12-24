package ng.zubekobo.core;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;

/** Phase F: staff enrollment, password plus authenticator sign-in, Command reads and Tier 3 review. */
@TestPropertySource(properties = "zubekobo.command.enabled=true")
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class CommandHttpTests extends CustomerHttpTest {
    private static final String C = "/api/v1/command";
    private static final String PASSWORD = "harbour violet signal 2718 lantern";

    record Staff(String cookie, String csrf) {}

    HttpResponse<String> staffGet(String path, String cookie) throws Exception {
        var request = HttpRequest.newBuilder(URI.create(origin() + path)).timeout(Duration.ofSeconds(30));
        if (cookie != null) request.header("Cookie", cookie);
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    HttpResponse<String> staffPost(String path, String cookie, String csrf, String body) throws Exception {
        var request = HttpRequest.newBuilder(URI.create(origin() + path)).timeout(Duration.ofSeconds(30))
                .header("Origin", origin());
        if (cookie != null) request.header("Cookie", cookie);
        if (csrf != null) request.header("X-CSRF-Token", csrf);
        if (body == null) {
            request.POST(HttpRequest.BodyPublishers.noBody());
        } else {
            request.header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body));
        }
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    static String cookieOf(HttpResponse<String> response, String name) {
        for (String header : response.headers().allValues("set-cookie")) {
            if (header.startsWith(name + "=")) return header.split(";", 2)[0];
        }
        throw new AssertionError("Missing cookie " + name);
    }

    static String code(byte[] secret, int offset) {
        return Totp.code(secret, Totp.currentStep(Instant.now().getEpochSecond()) + offset);
    }

    HttpResponse<String> password(String username, String password) throws Exception {
        return staffPost(C + "/login", null, null, json.writeValueAsString(json.createObjectNode()
                .put("username", username).put("password", password)));
    }

    HttpResponse<String> mfa(String challengeCookie, String field, String value) throws Exception {
        return staffPost(C + "/mfa/verify", challengeCookie, null,
                json.writeValueAsString(json.createObjectNode().put(field, value)));
    }

    Staff staffSignIn(String field, String value) throws Exception {
        var stage = password("owner_ada", PASSWORD);
        assertThat(stage.statusCode()).as(stage.body()).isEqualTo(200);
        var done = mfa(cookieOf(stage, "zk_staff_mfa"), field, value);
        assertThat(done.statusCode()).as(done.body()).isEqualTo(200);
        return new Staff(cookieOf(done, "zk_staff"), read(done).get("csrfToken").asString());
    }

    long auditCount(String condition) throws Exception {
        return adminLong("SELECT count(*) FROM staff.access_audit WHERE " + condition);
    }

    @Test
    @Order(1)
    void anonymousGets401AndCustomerOrDemoSessionsGet403() throws Exception {
        for (String path : new String[]{"/me", "/overview", "/activity", "/reviews", "/audit"}) {
            assertThat(staffGet(C + path, null).statusCode()).as(path).isEqualTo(401);
        }
        var customer = customer("c_cmd_tolu", "Tolu C");
        for (String path : new String[]{"/me", "/overview", "/reviews", "/audit"}) {
            assertThat(staffGet(C + path, customer.cookie()).statusCode()).as(path).isEqualTo(403);
            assertThat(staffGet(C + path, "zk_session=" + "a".repeat(43)).statusCode()).as(path).isEqualTo(403);
        }
        // A customer CSRF proof is not a staff proof.
        assertThat(staffPost(C + "/logout", customer.cookie(), customer.csrf(), null).statusCode()).isEqualTo(403);
        // Exact origin on every POST, and no other routes.
        var foreign = HttpRequest.newBuilder(URI.create(origin() + C + "/login")).header("Origin", "http://evil.example")
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString("{\"username\":\"x\",\"password\":\"y\"}")).build();
        assertThat(client.send(foreign, HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(403);
        assertThat(staffGet(C + "/staff", null).statusCode()).isIn(401, 403, 404);
        var page = staffGet("/command.html", null);
        assertThat(page.statusCode()).isEqualTo(200);
        assertThat(page.headers().firstValue("content-security-policy").orElseThrow()).contains("default-src 'none'");
        assertThat(page.headers().firstValue("permissions-policy").orElseThrow()).contains("camera=()");
    }

    @Test
    @Order(2)
    void enrollSignInReviewAndRevoke() throws Exception {
        // ---- bootstrap: once only, read-only owner, single-use invitation
        var invitation = StaffBootstrap.bootstrap(db.getJdbcUrl(), db.getUsername(), db.getPassword()).token();
        try {
            StaffBootstrap.bootstrap(db.getJdbcUrl(), db.getUsername(), db.getPassword());
            throw new AssertionError("Second bootstrap must be refused");
        } catch (StaffBootstrap.Refused expected) {
            // refused
        }
        assertThat(adminLong("SELECT count(*) FROM staff.invitation WHERE token_hash = sha256(convert_to('"
                + invitation + "','UTF8'))")).as("only a digest is stored").isOne();

        String start = "{\"invitation\":\"%s\"}";
        assertThat(staffPost(C + "/enrollment/start", null, null, start.formatted("b".repeat(43))).statusCode())
                .isEqualTo(404);
        var started = staffPost(C + "/enrollment/start", null, null, start.formatted(invitation));
        assertThat(started.statusCode()).as(started.body()).isEqualTo(200);
        String secretText = read(started).get("secret").asString();
        assertThat(read(started).get("uri").asString()).startsWith("otpauth://totp/");
        byte[] secret = Totp.fromBase32(secretText);

        var enrollBody = json.createObjectNode().put("invitation", invitation).put("username", "owner_ada")
                .put("password", PASSWORD).put("secret", secretText);
        enrollBody.put("code", "000000".equals(code(secret, 0)) ? "111111" : "000000");
        assertThat(staffPost(C + "/enrollment", null, null, json.writeValueAsString(enrollBody)).statusCode())
                .as("wrong first code").isEqualTo(401);
        enrollBody.put("password", "password");
        enrollBody.put("code", code(secret, -1));
        assertThat(staffPost(C + "/enrollment", null, null, json.writeValueAsString(enrollBody)).statusCode())
                .as("weak password").isEqualTo(422);
        enrollBody.put("password", PASSWORD);
        var enrolled = staffPost(C + "/enrollment", null, null, json.writeValueAsString(enrollBody));
        assertThat(enrolled.statusCode()).as(enrolled.body()).isEqualTo(201);
        var recovery = read(enrolled).get("recoveryCodes");
        assertThat(recovery.size()).isEqualTo(10);
        assertThat(staffPost(C + "/enrollment", null, null, json.writeValueAsString(enrollBody)).statusCode())
                .as("invitation is single use").isEqualTo(404);
        assertThat(adminLong("SELECT count(*) FROM staff.principal WHERE status='ACTIVE'")).isOne();

        // ---- password stage alone gives no session and no data
        assertThat(password("owner_ada", PASSWORD + "x").statusCode()).isEqualTo(401);
        assertThat(password("nobody_here", PASSWORD).statusCode()).isEqualTo(401);
        var stage = password("owner_ada", PASSWORD);
        assertThat(stage.statusCode()).isEqualTo(200);
        assertThat(read(stage).get("stage").asString()).isEqualTo("MFA_REQUIRED");
        String challenge = cookieOf(stage, "zk_staff_mfa");
        assertThat(stage.headers().allValues("set-cookie")).noneMatch(h -> h.startsWith("zk_staff="));
        assertThat(staffGet(C + "/overview", challenge).statusCode()).isEqualTo(401);
        String wrong = code(secret, 0).equals("123456") ? "654321" : "123456";
        assertThat(mfa(challenge, "code", wrong).statusCode()).isEqualTo(401);

        // ---- authenticator code completes sign-in; the same code never works twice
        String used = code(secret, 0);
        var done = mfa(challenge, "code", used);
        assertThat(done.statusCode()).as(done.body()).isEqualTo(200);
        var owner = new Staff(cookieOf(done, "zk_staff"), read(done).get("csrfToken").asString());
        assertThat(mfa(challenge, "code", code(secret, 1)).statusCode()).as("challenge is single use").isEqualTo(401);
        var replay = password("owner_ada", PASSWORD);
        assertThat(mfa(cookieOf(replay, "zk_staff_mfa"), "code", used).statusCode()).isEqualTo(401);

        var me = read(staffGet(C + "/me", owner.cookie()));
        assertThat(me.get("username").asString()).isEqualTo("owner_ada");
        assertThat(me.get("permissions").toString()).isEqualTo("[\"AUDIT_READ\",\"OVERVIEW_READ\"]");

        // ---- a customer's Tier 3 application waits for a reviewer, not a simulation
        var bisi = customer("c_cmd_bisi", "Bisi C");
        assertThat(applyTier(bisi, "TIER_1", "DEMO-ID-01", null, UUID.randomUUID())).isEqualTo("APPROVED");
        assertThat(applyTier(bisi, "TIER_2", "DEMO-SELFIE-01", null, UUID.randomUUID())).isEqualTo("APPROVED");
        UUID key = UUID.randomUUID();
        assertThat(applyTier(bisi, "TIER_3", "DEMO-ADDR-01", "DEMO-BILL-01", key)).isEqualTo("IN_REVIEW");

        // ---- read-only owner: overview yes, review queue no (and the denial is audited)
        var overview = staffGet(C + "/overview?range=today", owner.cookie());
        assertThat(overview.statusCode()).as(overview.body()).isEqualTo(200);
        JsonNode figures = read(overview).get("figures");
        assertThat(figures.get("customers").get("total").asLong()).isEqualTo(2);
        assertThat(figures.get("verification").get("inReview").asLong()).isOne();
        assertThat(figures.get("ledgerIssuesNow").asLong()).isZero();
        assertThat(read(overview).get("timeZone").asString()).isEqualTo("Africa/Lagos");
        assertThat(staffGet(C + "/overview?range=year", owner.cookie()).statusCode()).isEqualTo(400);
        var activity = read(staffGet(C + "/activity", owner.cookie())).get("items");
        assertThat(activity.toString()).contains("c_***").doesNotContain("c_cmd_bisi").doesNotContain("Bisi");
        var verifyOnly = read(staffGet(C + "/activity?group=VERIFICATION", owner.cookie())).get("items");
        assertThat(verifyOnly.size()).isPositive();
        verifyOnly.forEach(i -> assertThat(i.get("kind").asString()).startsWith("VERIFY_"));
        assertThat(read(staffGet(C + "/activity?group=BILLS", owner.cookie())).get("items").size()).isZero();
        assertThat(staffGet(C + "/activity?group=STOCKS", owner.cookie()).statusCode()).isEqualTo(400);
        assertThat(staffGet(C + "/reviews", owner.cookie()).statusCode()).isEqualTo(403);
        assertThat(auditCount("outcome='DENIED' AND reason='MISSING_PERMISSION' AND permission='VERIFY_REVIEW'"))
                .isOne();

        // ---- granting a permission ends the session; sign in again with the next code
        StaffBootstrap.grant(db.getJdbcUrl(), db.getUsername(), db.getPassword(), "VERIFY_REVIEW");
        assertThat(staffGet(C + "/overview", owner.cookie()).statusCode()).isEqualTo(401);
        long loginStep = Totp.currentStep(Instant.now().getEpochSecond()) + 1;
        var reviewer = staffSignIn("code", Totp.code(secret, loginStep));

        var queue = read(staffGet(C + "/reviews", reviewer.cookie())).get("items");
        assertThat(queue.size()).isOne();
        assertThat(queue.get(0).get("customer").asString()).isEqualTo("c_***");
        assertThat(queue.get(0).get("simulatedCheck").get("outcome").asString()).isEqualTo("APPROVED");
        assertThat(queue.get(0).toString()).doesNotContain("customerId");

        // ---- sensitive decision needs a code from the last five minutes
        admin("UPDATE staff.login_session SET issued_at = issued_at - interval '6 minutes', "
                + "mfa_at = mfa_at - interval '6 minutes' WHERE revoked_at IS NULL");
        String decision = C + "/reviews/" + key + "/decision";
        var stale = staffPost(decision, reviewer.cookie(), reviewer.csrf(), "{\"decision\":\"APPROVE\"}");
        assertThat(stale.statusCode()).isEqualTo(403);
        assertThat(read(stale).get("code").asString()).isEqualTo("STEP_UP_REQUIRED");
        assertThat(staffPost(decision, reviewer.cookie(), null, "{\"decision\":\"APPROVE\"}").statusCode())
                .as("CSRF proof required").isEqualTo(403);
        assertThat(staffPost(C + "/step-up", reviewer.cookie(), reviewer.csrf(),
                "{\"code\":\"" + Totp.code(secret, loginStep) + "\"}").statusCode()).as("used code").isEqualTo(401);
        // The next step must be inside the one-step drift window, so wait for the clock if needed.
        while (Totp.currentStep(Instant.now().getEpochSecond()) < loginStep) Thread.sleep(250);
        var stepped = staffPost(C + "/step-up", reviewer.cookie(), reviewer.csrf(),
                "{\"code\":\"" + Totp.code(secret, loginStep + 1) + "\"}");
        assertThat(stepped.statusCode()).as(stepped.body()).isEqualTo(200);
        assertThat(staffPost(decision, reviewer.cookie(), reviewer.csrf(),
                "{\"decision\":\"REJECT\",\"reason\":\"MADE_UP\"}").statusCode()).isEqualTo(422);
        var approved = staffPost(decision, reviewer.cookie(), reviewer.csrf(), "{\"decision\":\"APPROVE\"}");
        assertThat(approved.statusCode()).as(approved.body()).isEqualTo(200);
        assertThat(read(approved).get("tier").asString()).isEqualTo("TIER_3");
        assertThat(read(approved).get("replay").asBoolean()).isFalse();
        var again2 = staffPost(decision, reviewer.cookie(), reviewer.csrf(), "{\"decision\":\"APPROVE\"}");
        assertThat(read(again2).get("replay").asBoolean()).isTrue();
        assertThat(staffPost(decision, reviewer.cookie(), reviewer.csrf(),
                "{\"decision\":\"REJECT\",\"reason\":\"STALE_DOCUMENT\"}").statusCode()).isEqualTo(409);
        assertThat(read(get("/api/v1/customer/verification", bisi.cookie())).get("tier").asString()).isEqualTo("TIER_3");

        // ---- story v2: a typed Tier 3 entry reaches the same staff queue, labelled, with no typed value
        var tolu = customer("c_cmd_typed", "Typed C");
        assertThat(applyTyped(tolu, "TIER_1", "{\"alias\":\"Demo-Tolusent\",\"practiceCode\":\"ZK-NIN-4826\"}",
                UUID.randomUUID())).isEqualTo("APPROVED");
        assertThat(applyTyped(tolu, "TIER_2", "{\"documentType\":\"PRACTICE_LICENCE\",\"documentCode\":\"ZK-ID-3159\","
                + "\"selfie\":\"CAMERA\"}", UUID.randomUUID())).isEqualTo("APPROVED");
        UUID typedKey = UUID.randomUUID();
        assertThat(applyTyped(tolu, "TIER_3", "{\"unit\":\"14\",\"street\":\"Tolusent\",\"proofType\":\"ELECTRICITY\","
                + "\"billCode\":\"ZK-BILL-8041\"}", typedKey)).isEqualTo("IN_REVIEW");
        var typedQueue = read(staffGet(C + "/reviews", reviewer.cookie())).get("items");
        assertThat(typedQueue.size()).isOne();
        assertThat(typedQueue.toString()).contains("Typed").doesNotContain("Tolusent").doesNotContain("ZK-BILL");
        var typedRejected = staffPost(C + "/reviews/" + typedKey + "/decision", reviewer.cookie(), reviewer.csrf(),
                "{\"decision\":\"REJECT\",\"reason\":\"STALE_DOCUMENT\"}");
        assertThat(typedRejected.statusCode()).as(typedRejected.body()).isEqualTo(200);
        assertThat(read(get("/api/v1/customer/verification", tolu.cookie())).get("tier").asString()).isEqualTo("TIER_2");
        assertThat(adminLong("SELECT count(*) FROM verify.event WHERE kind='APPROVED' AND actor='STAFF' "
                + "AND decided_by IS NOT NULL")).isOne();
        assertThat(read(staffGet(C + "/reviews", reviewer.cookie())).get("items").size()).isZero();

        // ---- redacted audit trail, append-only
        var audit = read(staffGet(C + "/audit", reviewer.cookie())).get("items").toString();
        assertThat(audit).contains("TIER3_REVIEW").contains("STEP_UP").contains("GRANT")
                .doesNotContain(key.toString());
        try {
            admin("SET ROLE zk_staff_owner", "DELETE FROM staff.access_audit");
            throw new AssertionError("audit must be append-only");
        } catch (java.sql.SQLException expected) {
            assertThat(expected.getMessage()).contains("append-only");
        }

        // ---- Phase I: Forgot PIN is reviewed by a person who never sees or chooses the PIN
        assertThat(staffGet(C + "/security", reviewer.cookie()).statusCode()).as("needs SECURITY_REVIEW").isEqualTo(403);
        reauth(bisi, passwords.get("c_cmd_bisi"));
        var requested = raw("/api/v1/customer/security/recovery", bisi, null, null);
        assertThat(read(requested).get("recovery").asString()).isEqualTo("PENDING");
        StaffBootstrap.grant(db.getJdbcUrl(), db.getUsername(), db.getPassword(), "SECURITY_REVIEW");
        while (Totp.currentStep(Instant.now().getEpochSecond()) < loginStep + 1) Thread.sleep(250);
        var guard = staffSignIn("code", Totp.code(secret, loginStep + 2));
        var securityQueue = read(staffGet(C + "/security", guard.cookie()));
        assertThat(securityQueue.get("recoveries").size()).isOne();
        assertThat(securityQueue.toString()).doesNotContain("c_cmd_bisi").doesNotContain("Bisi C").doesNotContain(PIN);
        String recoveryId = securityQueue.get("recoveries").get(0).get("id").asString();
        String recoveryDecision = C + "/security/recoveries/" + recoveryId + "/decision";
        assertThat(staffPost(recoveryDecision, guard.cookie(), null, "{\"decision\":\"APPROVE\"}").statusCode()).isEqualTo(403);
        var granted = staffPost(recoveryDecision, guard.cookie(), guard.csrf(), "{\"decision\":\"APPROVE\"}");
        assertThat(granted.statusCode()).as(granted.body()).isEqualTo(200);
        assertThat(read(granted).get("outcome").asString()).isEqualTo("APPROVED");
        assertThat(staffPost(recoveryDecision, guard.cookie(), guard.csrf(), "{\"decision\":\"REJECT\"}").statusCode()).isEqualTo(409);
        assertThat(get("/api/v1/customer/me", bisi.cookie()).statusCode()).as("every customer session ended").isEqualTo(401);
        var back = signIn("c_cmd_bisi", passwords.get("c_cmd_bisi"));
        var state = read(get("/api/v1/customer/security", back.cookie()));
        assertThat(state.get("pinSet").asBoolean()).isFalse();
        assertThat(state.get("resetAllowed").asBoolean()).isTrue();
        assertThat(raw("/api/v1/customer/security/pin", back, "{\"pin\":\"615204\"}", null).statusCode())
                .as("a fresh password check is still needed").isEqualTo(403);
        setUpPin(back, passwords.get("c_cmd_bisi"), "615204");
        assertThat(read(get("/api/v1/customer/security", back.cookie())).get("resetAllowed").asBoolean()).isFalse();
        assertThat(read(get("/api/v1/customer/inbox", back.cookie())).get("items").toString())
                .contains("RECOVERY_APPROVED").contains("PIN_RESET");
        assertThat(auditCount("target='PIN_RECOVERY' AND outcome='SUCCEEDED' AND permission='SECURITY_REVIEW'")).isOne();

        // ---- M4: Shield holds transfers; a reviewer releases one (posted once) and rejects another (freed)
        var payer = customer("c_risk_ada", "Ada Risky");
        setTier("c_risk_ada", "TIER_3");
        var usual = customer("c_risk_bisi", "Bisi Usual");
        var first = customer("c_risk_chi", "Chi First");
        var second = customer("c_risk_dee", "Dee Second");
        for (int i = 0; i < 3; i++) assertThat(send(payer, accountNumber(usual), 200_000, null).statusCode()).isEqualTo(201);
        var phone = signIn("c_risk_ada", passwords.get("c_risk_ada"), PHONE);
        long before = balance(phone);
        assertThat(send(phone, accountNumber(first), 3_000_000, null).statusCode()).isEqualTo(202);
        assertThat(send(phone, accountNumber(second), 2_500_000, null).statusCode()).isEqualTo(202);
        assertThat(available(phone)).isEqualTo(before - 5_500_000);
        assertThat(staffGet(C + "/risk", reviewer.cookie()).statusCode()).as("needs SECURITY_REVIEW").isIn(401, 403);
        var risk = read(staffGet(C + "/risk", guard.cookie()));
        assertThat(risk.get("cases").size()).isEqualTo(2);
        assertThat(risk.toString()).doesNotContain("c_risk_ada").doesNotContain("Ada Risky").doesNotContain("Chi First")
                .contains("much larger than usual");
        assertThat(risk.get("cases").get(0).get("summary").get("source").asString()).isEqualTo("TEMPLATE");
        assertThat(risk.get("last30Days").get("REVIEW").asInt()).isEqualTo(2);
        String release = null, reject = null;
        for (JsonNode c : risk.get("cases")) {
            if (c.get("amountKobo").asLong() == 3_000_000) release = c.get("id").asString(); else reject = c.get("id").asString();
        }
        String releaseUrl = C + "/risk/" + release + "/decision";
        assertThat(staffPost(releaseUrl, guard.cookie(), null, "{\"decision\":\"RELEASE\"}").statusCode()).isEqualTo(403);
        assertThat(staffPost(releaseUrl, guard.cookie(), guard.csrf(), "{\"decision\":\"MAYBE\"}").statusCode()).isEqualTo(400);
        var released = staffPost(releaseUrl, guard.cookie(), guard.csrf(), "{\"decision\":\"RELEASE\"}");
        assertThat(released.statusCode()).as(released.body()).isEqualTo(200);
        assertThat(read(released).get("outcome").asString()).isEqualTo("RELEASED");
        assertThat(staffPost(releaseUrl, guard.cookie(), guard.csrf(), "{\"decision\":\"REJECT\"}").statusCode()).isEqualTo(409);
        var rejected = staffPost(C + "/risk/" + reject + "/decision", guard.cookie(), guard.csrf(), "{\"decision\":\"REJECT\"}");
        assertThat(read(rejected).get("outcome").asString()).isEqualTo("REJECTED");
        assertThat(balance(first)).as("received once").isEqualTo(13_000_000);
        assertThat(balance(second)).isEqualTo(10_000_000);
        assertThat(balance(phone)).isEqualTo(before - 3_000_000);
        assertThat(available(phone)).as("the rejected hold is free again").isEqualTo(before - 3_000_000);
        var states = read(get("/api/v1/customer/holds", phone.cookie())).get("items").toString();
        assertThat(states).contains("\"state\":\"SENT\"").contains("\"state\":\"REJECTED\"");
        assertThat(read(get("/api/v1/customer/inbox", phone.cookie())).toString()).contains("REVIEW_RELEASED").contains("REVIEW_REJECTED");
        assertThat(auditCount("target='RISK_REVIEW' AND outcome='SUCCEEDED' AND permission='SECURITY_REVIEW'")).isEqualTo(2);
        assertThat(adminLong("SELECT count(*) FROM payments.ledger_issue")).isZero();

        // ---- revocation applies on the next request
        StaffBootstrap.revoke(db.getJdbcUrl(), db.getUsername(), db.getPassword(), "VERIFY_REVIEW");
        assertThat(staffGet(C + "/reviews", reviewer.cookie()).statusCode()).isEqualTo(401);

        // ---- a recovery code opens only a restricted session that must replace the authenticator
        String recoveryCode = recovery.get(0).asString();
        var restricted = staffSignIn("recoveryCode", recoveryCode.toUpperCase());
        var blocked = staffGet(C + "/overview", restricted.cookie());
        assertThat(blocked.statusCode()).isEqualTo(403);
        assertThat(read(blocked).get("code").asString()).isEqualTo("FACTOR_RESET_REQUIRED");
        assertThat(read(staffGet(C + "/me", restricted.cookie())).get("factorResetRequired").asBoolean()).isTrue();
        assertThat(staffPost(C + "/step-up", restricted.cookie(), restricted.csrf(),
                "{\"code\":\"" + code(secret, 1) + "\"}").statusCode()).isEqualTo(401);
        var again = password("owner_ada", PASSWORD);
        assertThat(mfa(cookieOf(again, "zk_staff_mfa"), "recoveryCode", recoveryCode).statusCode())
                .as("recovery codes are single use").isEqualTo(401);
        var started2 = staffPost(C + "/factor/start", restricted.cookie(), restricted.csrf(), null);
        assertThat(started2.statusCode()).as(started2.body()).isEqualTo(200);
        String newSecretText = read(started2).get("secret").asString();
        byte[] newSecret = Totp.fromBase32(newSecretText);
        var reset = staffPost(C + "/factor/reset", restricted.cookie(), restricted.csrf(), json.writeValueAsString(
                json.createObjectNode().put("secret", newSecretText).put("code", code(newSecret, 0))));
        assertThat(reset.statusCode()).as(reset.body()).isEqualTo(201);
        assertThat(read(reset).get("recoveryCodes").size()).isEqualTo(10);
        assertThat(staffGet(C + "/me", restricted.cookie()).statusCode()).as("every session ended").isEqualTo(401);
        var oldCode = password("owner_ada", PASSWORD);
        assertThat(mfa(cookieOf(oldCode, "zk_staff_mfa"), "recoveryCode", recovery.get(1).asString()).statusCode())
                .as("old recovery codes revoked").isEqualTo(401);
        var oldKey = password("owner_ada", PASSWORD);
        assertThat(mfa(cookieOf(oldKey, "zk_staff_mfa"), "code", code(secret, 1)).statusCode())
                .as("old key replaced").isEqualTo(401);

        // ---- the new key works; the revoked permission stays revoked; sign-out ends the session
        var last = staffSignIn("code", code(newSecret, 1));
        assertThat(staffGet(C + "/overview", last.cookie()).statusCode()).isEqualTo(200);
        assertThat(staffGet(C + "/reviews", last.cookie()).statusCode()).isEqualTo(403);
        assertThat(staffPost(C + "/logout", last.cookie(), last.csrf(), null).statusCode()).isEqualTo(204);
        assertThat(staffGet(C + "/overview", last.cookie()).statusCode()).isEqualTo(401);
        assertThat(auditCount("operation='FACTOR_RESET' AND outcome='SUCCEEDED'")).isOne();
    }

    @Test
    @Order(3)
    void fiveWrongPasswordsLockThatUsername() throws Exception {
        // Unknown names are throttled the same way, so the response never reveals which names exist.
        for (int i = 0; i < 5; i++) assertThat(password("ghost_name", "wrong password number " + i).statusCode())
                .isEqualTo(401);
        var locked = password("ghost_name", PASSWORD);
        assertThat(locked.statusCode()).isEqualTo(429);
        assertThat(locked.headers().firstValue("retry-after")).isPresent();
        assertThat(password("GHOST_NAME ", PASSWORD).statusCode()).as("normalized").isEqualTo(429);
        assertThat(password("owner_ada", PASSWORD).statusCode()).as("other names unaffected").isEqualTo(200);
    }

    String applyTyped(Session s, String target, String practice, UUID key) throws Exception {
        var r = post("/api/v1/customer/verification-applications", s, "{\"requestId\":\"" + key + "\",\"targetTier\":\""
                + target + "\",\"practice\":" + practice + "}", null);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return read(r).get("outcome").asString();
    }

    String applyTier(Session s, String target, String fixture, String extra, UUID key) throws Exception {
        var body = json.createObjectNode().put("requestId", key.toString()).put("targetTier", target).put("fixture", fixture);
        if (extra != null) body.put("extraFixture", extra);
        var r = post("/api/v1/customer/verification-applications", s, json.writeValueAsString(body), null);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return read(r).get("outcome").asString();
    }
}
