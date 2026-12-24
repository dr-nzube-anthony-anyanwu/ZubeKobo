package ng.zubekobo.core;

import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Phase I acceptance tests (docs/ZubeKobo-Security-Tests.md) on a disposable database: PIN set-up and
 * screening (01, 02), approval at every protected route (03), forged and missing proofs (05), replays (06),
 * lockout including parallel guesses (08), freeze, change, sessions, Shield observation and redaction (14).
 */
class TransactionSecurityHttpTests extends CustomerHttpTest {
    private static final String C = "/api/v1/customer/";

    Session tier1(Session s) throws Exception {
        var r = post(C + "verification-applications", s, "{\"requestId\":\"" + UUID.randomUUID()
                + "\",\"targetTier\":\"TIER_1\",\"fixture\":\"DEMO-ID-01\"}", null);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return s;
    }

    void tier(String username, String tier) throws Exception {
        admin("UPDATE verify.customer_tier SET tier='" + tier + "' WHERE customer_id=(SELECT customer_id FROM "
                + "identity.customer_profile WHERE username='" + username + "')");
    }

    // The PIN set-up's own password check is still fresh; age it so the next step needs a new one.
    void staleReauth(String username) throws Exception {
        admin("UPDATE security.reauth SET at = now() - interval '10 minutes' WHERE customer_id = "
                + "(SELECT customer_id FROM identity.customer_profile WHERE username = '" + username + "')");
    }

    String number(Session s) throws Exception { return me(s).get("wallet").get("accountNumber").asString(); }

    String review(Session s, String to, long kobo) throws Exception {
        var r = post(C + "transfer-intents", s, "{\"recipientAccountNumber\":\"" + to + "\",\"amountKobo\":" + kobo + "}", null);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        return read(r).get("intentId").asString();
    }

    HttpResponse<String> confirm(Session s, String intent, String body, String key) throws Exception {
        return raw(C + "transfer-intents/" + intent + "/confirm", s, body, key);
    }

    JsonNode security(Session s) throws Exception { return read(get(C + "security", s.cookie())); }

    String code(HttpResponse<String> r) { return read(r).get("code").asString(); }

    long payments() throws Exception { return adminLong("SELECT count(*) FROM payments.payment WHERE state = 'POSTED'"); }

    @Test
    void pinSetUpNeedsAFreshPasswordCheckAndRefusesSimplePins() throws Exception {
        var ada = customerWithoutPin("sec_setup", "Setup Ada");
        assertThat(security(ada).get("pinSet").asBoolean()).isFalse();
        assertThat(adminLong("SELECT count(*) FROM security.pin p JOIN identity.customer_profile c ON c.customer_id = p.customer_id "
                + "WHERE c.username = 'sec_setup'")).as("no default PIN").isZero();
        var stale = raw(C + "security/pin", ada, "{\"pin\":\"048213\"}", null);
        assertThat(stale.statusCode()).isEqualTo(403);
        assertThat(code(stale)).isEqualTo("REAUTH_REQUIRED");
        var wrong = raw(C + "security/reauth", ada, "{\"password\":\"not the password at all\"}", null);
        assertThat(code(wrong)).isEqualTo("REAUTH_FAILED");
        reauth(ada, passwords.get("sec_setup"));
        for (String bad : new String[]{"123456", "654321", "111111", "121212", "123123", "12345", "1234567", "12a456", "１２３４５６", " 48213"}) {
            var r = raw(C + "security/pin", ada, json.writeValueAsString(json.createObjectNode().put("pin", bad)), null);
            assertThat(r.statusCode()).as(bad).isEqualTo(422);
            assertThat(code(r)).isEqualTo("PIN_INVALID");
        }
        // A number instead of a string would lose the leading zero: refused.
        assertThat(raw(C + "security/pin", ada, "{\"pin\":48213}", null).statusCode()).isEqualTo(400);
        var created = raw(C + "security/pin", ada, "{\"pin\":\"048213\"}", null);
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        var again = raw(C + "security/pin", ada, "{\"pin\":\"907314\"}", null);
        assertThat(again.statusCode()).as("set-up cannot replace a PIN").isEqualTo(409);
        String verifier = text("SELECT p.verifier FROM security.pin p JOIN identity.customer_profile c ON c.customer_id = p.customer_id "
                + "WHERE c.username = 'sec_setup' AND p.revoked_at IS NULL");
        assertThat(verifier).startsWith("$argon2id$v=19$m=19456,t=2,p=1$").doesNotContain("048213");

        // Two simultaneous set-ups: exactly one PIN.
        var bisi = customerWithoutPin("sec_race", "Race Bisi");
        reauth(bisi, passwords.get("sec_race"));
        var start = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        List<Future<Integer>> results = new ArrayList<>();
        for (String pin : new String[]{"394817", "502938"}) {
            results.add(pool.submit(() -> {
                start.await();
                return raw(C + "security/pin", bisi, "{\"pin\":\"" + pin + "\"}", null).statusCode();
            }));
        }
        start.countDown();
        var codes = new ArrayList<Integer>();
        for (var f : results) codes.add(f.get(60, TimeUnit.SECONDS));
        pool.shutdown();
        assertThat(codes).containsExactlyInAnyOrder(201, 409);
        assertThat(adminLong("SELECT count(*) FROM security.pin p JOIN identity.customer_profile c ON c.customer_id = p.customer_id "
                + "WHERE c.username = 'sec_race'")).isEqualTo(1);
    }

    @Test
    void everyProtectedRouteNeedsItsOwnFreshProof() throws Exception {
        var noPin = tier1(customerWithoutPin("sec_none", "No Pin"));
        var ada = tier1(customer("sec_ada", "Ada Approve"));
        var bisi = customer("sec_bisi", "Bisi Approve");
        long before = payments();

        // No PIN yet: set-up is required before the first protected action.
        var setUp = confirm(noPin, review(noPin, number(bisi), 100_000), null, UUID.randomUUID().toString());
        assertThat(setUp.statusCode()).isEqualTo(428);
        assertThat(code(setUp)).isEqualTo("PIN_SETUP_REQUIRED");

        String intent = review(ada, number(bisi), 2_500_000);
        String key = UUID.randomUUID().toString();
        var missing = confirm(ada, intent, null, key);
        assertThat(missing.statusCode()).isEqualTo(403);
        assertThat(code(missing)).isEqualTo("APPROVAL_REQUIRED");
        for (String forged : new String[]{"{\"approved\":true}", "{\"pin\":284716}", "{\"pin\":\"284716\",\"passkey\":{}}",
                "{\"pin\":\"284716\",\"amountKobo\":1}"}) {
            assertThat(confirm(ada, intent, forged, key).statusCode()).as(forged).isEqualTo(400);
        }
        var wrongPin = confirm(ada, intent, "{\"pin\":\"999998\"}", key);
        assertThat(wrongPin.statusCode()).isEqualTo(403);
        assertThat(code(wrongPin)).isEqualTo("INVALID_PIN");
        assertThat(read(wrongPin).get("attemptsRemaining").asInt()).isEqualTo(4);
        assertThat(wrongPin.body()).doesNotContain("argon2").doesNotContain("999998");
        assertThat(payments()).as("nothing moved").isEqualTo(before);
        assertThat(balance(ada)).isEqualTo(10_000_000);

        var paid = confirm(ada, intent, "{\"pin\":\"" + PIN + "\"}", key);
        assertThat(paid.statusCode()).as(paid.body()).isEqualTo(201);
        String reference = read(paid).get("reference").asString();
        // A retry after a lost reply proves the PIN again and gets the original result, once.
        var replay = confirm(ada, intent, "{\"pin\":\"" + PIN + "\"}", key);
        assertThat(replay.statusCode()).isEqualTo(200);
        assertThat(read(replay).get("reference").asString()).isEqualTo(reference);
        assertThat(balance(ada)).isEqualTo(7_500_000);
        assertThat(balance(bisi)).isEqualTo(12_500_000);
        // A second transfer asks again: no "verified for five minutes".
        assertThat(confirm(ada, review(ada, number(bisi), 100_000), null, UUID.randomUUID().toString()).statusCode()).isEqualTo(403);

        // Savings, loans and saved recipients: refused without proof, allowed with it.
        var goal = read(post(C + "savings", ada, "{\"name\":\"Laptop\",\"targetKobo\":1000000}", null)).get("id").asString();
        assertThat(raw(C + "savings/" + goal + "/deposits", ada, "{\"amountKobo\":1000}", UUID.randomUUID().toString()).statusCode()).isEqualTo(403);
        assertThat(post(C + "savings/" + goal + "/deposits", ada, "{\"amountKobo\":1000}", UUID.randomUUID().toString()).statusCode()).isEqualTo(201);
        assertThat(raw(C + "savings/" + goal + "/withdrawals", ada, "{\"amountKobo\":1000}", UUID.randomUUID().toString()).statusCode()).isEqualTo(403);
        assertThat(raw(C + "beneficiaries", ada, "{\"accountNumber\":\"" + number(bisi) + "\",\"nickname\":\"Bisi\"}",
                UUID.randomUUID().toString()).statusCode()).isEqualTo(403);
        assertThat(post(C + "beneficiaries", ada, "{\"accountNumber\":\"" + number(bisi) + "\",\"nickname\":\"Bisi\"}",
                UUID.randomUUID().toString()).statusCode()).isEqualTo(201);
        tier("sec_ada", "TIER_2");
        var quote = read(post(C + "loan-quotes", ada, "{\"principalKobo\":1000000,\"months\":2}", null)).get("id").asString();
        assertThat(raw(C + "loan-quotes/" + quote + "/accept", ada, null, UUID.randomUUID().toString()).statusCode()).isEqualTo(403);
        assertThat(post(C + "loan-quotes/" + quote + "/accept", ada, null, UUID.randomUUID().toString()).statusCode()).isEqualTo(201);
        var loan = read(get(C + "loans", ada.cookie())).get("active").get("id").asString();
        assertThat(raw(C + "loans/" + loan + "/repayments", ada, "{\"amountKobo\":1000}", UUID.randomUUID().toString()).statusCode()).isEqualTo(403);
        assertThat(post(C + "loans/" + loan + "/repayments", ada, "{\"amountKobo\":1000}", UUID.randomUUID().toString()).statusCode()).isEqualTo(201);

        // A correct PIN never raises a limit: an unverified sender is still declined.
        var unverified = customer("sec_unv", "Unverified Uche");
        var declined = post(C + "transfer-intents/" + review(unverified, number(bisi), 100_000) + "/confirm", unverified, null,
                UUID.randomUUID().toString());
        assertThat(declined.statusCode()).isEqualTo(422);
        assertThat(read(declined).get("reason").asString()).isEqualTo("LIMIT_UNVERIFIED");
    }

    @Test
    void fiveWrongPinsLockEveryMethodAndParallelGuessesCannotDodgeIt() throws Exception {
        var ada = tier1(customer("sec_lock", "Lock Ada"));
        var bisi = customer("sec_lock2", "Lock Bisi");
        String intent = review(ada, number(bisi), 100_000);
        for (int i = 1; i <= 4; i++) {
            var r = confirm(ada, intent, "{\"pin\":\"999998\"}", UUID.randomUUID().toString());
            assertThat(code(r)).isEqualTo("INVALID_PIN");
            assertThat(read(r).get("warning").asBoolean()).as("warning from the third").isEqualTo(i >= 3);
        }
        var fifth = confirm(ada, intent, "{\"pin\":\"999998\"}", UUID.randomUUID().toString());
        assertThat(fifth.statusCode()).isEqualTo(423);
        assertThat(code(fifth)).isEqualTo("TEMPORARILY_LOCKED");
        assertThat(read(fifth).has("retryAt")).isTrue();
        var right = confirm(ada, intent, "{\"pin\":\"" + PIN + "\"}", UUID.randomUUID().toString());
        assertThat(code(right)).as("the right PIN is refused while locked").isEqualTo("TEMPORARILY_LOCKED");
        assertThat(code(confirm(ada, intent, "{\"passkey\":{\"challengeId\":\"" + UUID.randomUUID() + "\",\"credential\":{}}}",
                UUID.randomUUID().toString()))).as("another method cannot bypass the lock").isEqualTo("TEMPORARILY_LOCKED");
        assertThat(balance(ada)).isEqualTo(10_000_000);
        // Freeze stays available during a lockout; the inbox carries the alerts.
        assertThat(raw(C + "security/freeze", ada, null, null).statusCode()).isEqualTo(200);
        var inbox = read(get(C + "inbox", ada.cookie())).get("items").toString();
        assertThat(inbox).contains("PIN_WARNING").contains("LOCKED").contains("FROZEN");

        // Parallel wrong guesses from a fresh customer: never more than five recorded failures.
        var cira = tier1(customer("sec_par", "Parallel Cira"));
        String other = review(cira, number(bisi), 100_000);
        var start = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(8);
        List<Future<Integer>> futures = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            futures.add(pool.submit(() -> {
                start.await();
                return confirm(cira, other, "{\"pin\":\"999998\"}", UUID.randomUUID().toString()).statusCode();
            }));
        }
        start.countDown();
        for (var f : futures) assertThat(f.get(120, TimeUnit.SECONDS)).isIn(403, 423, 503);
        pool.shutdown();
        assertThat(adminLong("SELECT count(*) FROM security.attempt a JOIN identity.customer_profile c ON c.customer_id = a.customer_id "
                + "WHERE c.username = 'sec_par' AND a.outcome <> 'SUCCEEDED'")).isLessThanOrEqualTo(5);

        // When the lock expires, the right PIN works again. A third lockout in a day needs a review.
        admin("UPDATE security.account SET locked_until = now() - interval '1 second' WHERE customer_id = "
                + "(SELECT customer_id FROM identity.customer_profile WHERE username = 'sec_lock')");
        admin("UPDATE security.account SET frozen_at = NULL WHERE customer_id = "
                + "(SELECT customer_id FROM identity.customer_profile WHERE username = 'sec_lock')");
        assertThat(confirm(ada, intent, "{\"pin\":\"" + PIN + "\"}", UUID.randomUUID().toString()).statusCode()).isEqualTo(201);
        admin("INSERT INTO security.event(customer_id, kind, alert) SELECT customer_id, 'LOCKED', true FROM identity.customer_profile "
                + "WHERE username = 'sec_lock'");
        String next = review(ada, number(bisi), 100_000);
        HttpResponse<String> last = null;
        for (int i = 0; i < 5; i++) last = confirm(ada, next, "{\"pin\":\"999998\"}", UUID.randomUUID().toString());
        assertThat(code(last)).isEqualTo("TEMPORARILY_LOCKED");
        assertThat(read(last).get("recoveryRequired").asBoolean()).isTrue();
        assertThat(security(ada).get("recoveryRequired").asBoolean()).isTrue();
    }

    @Test
    void freezeBlocksOutgoingButNotIncomingAndUnfreezeNeedsFreshProof() throws Exception {
        var ada = tier1(customer("sec_frz", "Freeze Ada"));
        var bisi = tier1(customer("sec_frz2", "Freeze Bisi"));
        String intent = review(ada, number(bisi), 100_000);
        assertThat(raw(C + "security/freeze", ada, null, null).statusCode()).isEqualTo(200);
        var frozen = confirm(ada, intent, "{\"pin\":\"" + PIN + "\"}", UUID.randomUUID().toString());
        assertThat(frozen.statusCode()).isEqualTo(423);
        assertThat(code(frozen)).isEqualTo("FROZEN");
        // Money can still come in.
        assertThat(post(C + "transfer-intents/" + review(bisi, number(ada), 300_000) + "/confirm", bisi, null,
                UUID.randomUUID().toString()).statusCode()).isEqualTo(201);
        assertThat(balance(ada)).isEqualTo(10_300_000);
        staleReauth("sec_frz");
        assertThat(code(raw(C + "security/unfreeze", ada, "{\"pin\":\"" + PIN + "\"}", null))).isEqualTo("REAUTH_REQUIRED");
        reauth(ada, passwords.get("sec_frz"));
        assertThat(code(raw(C + "security/unfreeze", ada, "{\"pin\":\"999998\"}", null))).isEqualTo("INVALID_PIN");
        assertThat(raw(C + "security/unfreeze", ada, "{\"pin\":\"" + PIN + "\"}", null).statusCode()).isEqualTo(200);
        assertThat(confirm(ada, intent, "{\"pin\":\"" + PIN + "\"}", UUID.randomUUID().toString()).statusCode()).isEqualTo(201);
    }

    @Test
    void changingThePinNeedsTheOldOneAndRetiresIt() throws Exception {
        var ada = tier1(customer("sec_chg", "Change Ada"));
        var bisi = customer("sec_chg2", "Change Bisi");
        staleReauth("sec_chg");
        assertThat(code(raw(C + "security/pin/change", ada, "{\"currentPin\":\"" + PIN + "\",\"newPin\":\"730192\"}", null)))
                .isEqualTo("REAUTH_REQUIRED");
        reauth(ada, passwords.get("sec_chg"));
        assertThat(code(raw(C + "security/pin/change", ada, "{\"currentPin\":\"999998\",\"newPin\":\"730192\"}", null)))
                .isEqualTo("INVALID_PIN");
        int version = security(ada).get("credentialVersion").asInt();
        assertThat(raw(C + "security/pin/change", ada, "{\"currentPin\":\"" + PIN + "\",\"newPin\":\"730192\"}", null).statusCode()).isEqualTo(200);
        assertThat(security(ada).get("credentialVersion").asInt()).isEqualTo(version + 1);
        String intent = review(ada, number(bisi), 100_000);
        assertThat(code(confirm(ada, intent, "{\"pin\":\"" + PIN + "\"}", UUID.randomUUID().toString()))).isEqualTo("INVALID_PIN");
        assertThat(confirm(ada, intent, "{\"pin\":\"730192\"}", UUID.randomUUID().toString()).statusCode()).isEqualTo(201);
    }

    @Test
    void sessionsCanBeEndedOneByOneOrEverywhere() throws Exception {
        customer("sec_ses", "Session Ada");
        var first = signIn("sec_ses", passwords.get("sec_ses"));
        var second = signIn("sec_ses", passwords.get("sec_ses"));
        var sessions = security(second).get("sessions");
        assertThat(sessions.size()).isGreaterThanOrEqualTo(2);
        String other = null;
        for (var s : sessions) if (!s.get("current").asBoolean() && other == null) other = s.get("id").asString();
        assertThat(raw(C + "security/sessions/" + other + "/revoke", second, null, null).statusCode()).isEqualTo(204);
        assertThat(raw(C + "security/sign-out-everywhere", second, null, null).statusCode()).isEqualTo(204);
        assertThat(get(C + "me", second.cookie()).statusCode()).isEqualTo(401);
        assertThat(get(C + "me", first.cookie()).statusCode()).isEqualTo(401);
    }

    @Test
    void passkeysNeedLocalhostAndBadAssertionsCountAsFailures() throws Exception {
        var ada = tier1(customer("sec_pk", "Passkey Ada"));
        var bisi = customer("sec_pk2", "Passkey Bisi");
        reauth(ada, passwords.get("sec_pk"));
        var options = raw(C + "security/passkeys/options", ada, "{\"pin\":\"" + PIN + "\"}", null);
        assertThat(options.statusCode()).as("127.0.0.1 cannot be a relying party").isEqualTo(409);
        assertThat(code(options)).isEqualTo("PASSKEY_UNAVAILABLE");
        String intent = review(ada, number(bisi), 100_000);
        var bad = confirm(ada, intent, "{\"passkey\":{\"challengeId\":\"" + UUID.randomUUID() + "\",\"credential\":{}}}", UUID.randomUUID().toString());
        assertThat(bad.statusCode()).isEqualTo(403);
        assertThat(code(bad)).isEqualTo("APPROVAL_REQUIRED");
        assertThat(balance(ada)).isEqualTo(10_000_000);
    }

    // M4 replaced Phase I's observe-only Shield for transfers with a decision per transfer. Without the
    // intelligence service (this context) only the rules apply: a large payment to a new recipient from a
    // known device fires none, so it is allowed and recorded as ALLOW with no score. RiskShieldHttpTests
    // covers holds, the model and explanations.
    @Test
    void shieldDecidesEveryTransferAndAllowsWhenNoRuleFires() throws Exception {
        var ada = tier1(customer("sec_sh", "Shield Ada"));
        tier("sec_sh", "TIER_3");
        var usual = customer("sec_sh2", "Usual Bisi");
        var fresh = customer("sec_sh3", "New Chidi");
        for (long kobo : new long[]{200_000, 300_000, 250_000}) {
            assertThat(post(C + "transfer-intents/" + review(ada, number(usual), kobo) + "/confirm", ada, null,
                    UUID.randomUUID().toString()).statusCode()).isEqualTo(201);
        }
        var big = post(C + "transfer-intents/" + review(ada, number(fresh), 6_000_000) + "/confirm", ada, null, UUID.randomUUID().toString());
        assertThat(big.statusCode()).as("no rule fires and the model is off: allowed").isEqualTo(201);
        assertThat(text("SELECT s.decision || ':' || cardinality(s.reasons) || ':' || coalesce(s.score::text, 'none') "
                + "FROM security.shield s JOIN identity.customer_profile c ON c.customer_id = s.customer_id "
                + "WHERE c.username = 'sec_sh' AND s.operation = 'TRANSFER' ORDER BY s.at DESC LIMIT 1")).isEqualTo("ALLOW:0:none");
        assertThat(adminLong("SELECT count(*) FROM security.shield s JOIN identity.customer_profile c ON c.customer_id = s.customer_id "
                + "WHERE c.username = 'sec_sh' AND s.operation = 'TRANSFER'")).as("one decision per transfer").isEqualTo(4);
    }

    // Test 15: builds before phase I switch into zk_customer_app and never check approval. After the upgrade that
    // role has no money functions, so an older build cannot reopen unguarded debits. Only zk_customer_approved,
    // the role this build's pool uses, can reach them.
    @Test
    void olderBuildsCustomerRoleCannotMoveMoney() throws Exception {
        customer("sec_old", "Old Build");
        String z = "'\\x00'::bytea";
        String n = "gen_random_uuid()";
        for (String call : new String[]{
                "SELECT payments.claim(" + z + "," + n + "," + n + "," + n + ")",
                "SELECT payments.claim_bill(" + z + "," + n + "," + n + "," + n + ")",
                "SELECT payments.accept_loan(" + z + "," + n + "," + n + "," + n + "," + n + ")",
                "SELECT payments.add_beneficiary(" + z + "," + n + ",'x','y')",
                "SELECT payments.claim_movement(" + n + "," + n + "," + z + "," + n + ")",
                "SELECT payments.create_intent(" + z + ",'x',1)",
                "SELECT * FROM payments.limits(" + z + ")"}) {
            try {
                admin("SET ROLE zk_customer_app", call);
                throw new AssertionError("old role allowed: " + call);
            } catch (java.sql.SQLException expected) {
                assertThat(expected.getSQLState()).as(call).isEqualTo("42501");
            }
        }
        assertThat(text("SELECT pg_has_role('zk_customer_approved', 'zk_payments_writer', 'USAGE') "
                + "AND NOT pg_has_role('zk_customer_app', 'zk_payments_writer', 'MEMBER')")).isEqualTo("t");
        assertThat(text("SELECT pg_has_role('zk_runtime', 'zk_customer_approved', 'SET') "
                + "AND NOT pg_has_role('zk_runtime', 'zk_customer_approved', 'USAGE')")).isEqualTo("t");
    }

    // M6 (found while preparing the load measurement): a busy PIN checker used to record a FAILED attempt,
    // so under load a customer typing the right PIN could be warned, then locked out. Now a busy server is
    // refused (503, retryable) before any attempt is recorded, and a slot freed within three seconds is used.
    @Test
    void aBusyPinCheckerNeverCountsAsAWrongPinAndShortBurstsWait() throws Exception {
        var ada = tier1(customer("sec_busy", "Busy Ada"));
        var bisi = customer("sec_busy2", "Busy Bisi");
        var release = new CountDownLatch(1);
        var holding = new CountDownLatch(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            for (int i = 0; i < 2; i++) {
                pool.submit(() -> PasswordWork.run(() -> {
                    holding.countDown();
                    try { release.await(30, TimeUnit.SECONDS); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
                    return null;
                }));
            }
            assertThat(holding.await(10, TimeUnit.SECONDS)).isTrue();
            for (int i = 0; i < 6; i++) {
                var busy = confirm(ada, review(ada, number(bisi), 100_000), "{\"pin\":\"" + PIN + "\"}", UUID.randomUUID().toString());
                assertThat(busy.statusCode()).as(busy.body()).isEqualTo(503);
                assertThat(read(busy).get("retryable").asBoolean()).isTrue();
            }
            assertThat(adminLong("SELECT count(*) FROM security.attempt a JOIN identity.customer_profile c ON c.customer_id = a.customer_id "
                    + "WHERE c.username = 'sec_busy'")).as("busy refusals record no attempt at all").isZero();
            assertThat(security(ada).get("lockedUntil").isNull()).as("six busy refusals never lock").isTrue();
            // A slot freed within the wait is used: the approval succeeds instead of failing.
            var intent = review(ada, number(bisi), 100_000);
            var later = Executors.newSingleThreadScheduledExecutor();
            later.schedule(release::countDown, 1, TimeUnit.SECONDS);
            var waited = confirm(ada, intent, "{\"pin\":\"" + PIN + "\"}", UUID.randomUUID().toString());
            later.shutdown();
            assertThat(waited.statusCode()).as(waited.body()).isEqualTo(201);
        } finally {
            release.countDown();
        }
        assertThat(balance(bisi)).isEqualTo(10_100_000);
    }

    static String text(String query) throws Exception {
        try (var c = db.createConnection(""); var rows = c.createStatement().executeQuery(query)) {
            rows.next();
            return rows.getString(1);
        }
    }
}
