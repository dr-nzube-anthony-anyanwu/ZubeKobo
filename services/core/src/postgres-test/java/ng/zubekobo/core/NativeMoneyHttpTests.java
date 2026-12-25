package ng.zubekobo.core;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * M8.4: money from the phone (T24, second part). Transfers and bills go through the web's own approval,
 * Shield, limits and ledger code; the phone approves with the transaction PIN only; a repeated
 * Idempotency-Key answers with the first outcome and money moves once; browser credentials stay refused.
 */
@Import(NativeMoneyHttpTests.Stub.class)
@TestPropertySource(properties = {"zubekobo.app.enabled=true", "zubekobo.bills.enabled=true", "zubekobo.bills.poll-ms=200"})
class NativeMoneyHttpTests extends CustomerHttpTest {
    @TestConfiguration
    static class Stub {
        @Bean StubPay stubPay() { return new StubPay(); }
    }

    @DynamicPropertySource
    static void payKey(DynamicPropertyRegistry props) throws Exception {
        var file = Files.createTempFile("zk-pay", ".key");
        Files.writeString(file, Base64.getEncoder().encodeToString(new SecureRandom().generateSeed(32)));
        file.toFile().deleteOnExit();
        props.add("zubekobo.pay.key-file", file::toString);
    }

    // ---- helpers ---------------------------------------------------------------------------

    HttpRequest.Builder app(String path) {
        return HttpRequest.newBuilder(URI.create(origin() + "/api/v1/app" + path)).timeout(Duration.ofSeconds(30));
    }

    HttpResponse<String> appPost(String path, String body, String bearer, String key) throws Exception {
        var r = app(path).header("Authorization", "Bearer " + bearer);
        if (key != null) r.header("Idempotency-Key", key);
        if (body == null) r.POST(HttpRequest.BodyPublishers.noBody());
        else r.header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body));
        return client.send(r.build(), HttpResponse.BodyHandlers.ofString());
    }

    HttpResponse<String> appGet(String path, String bearer) throws Exception {
        return client.send(app(path).header("Authorization", "Bearer " + bearer).GET().build(), HttpResponse.BodyHandlers.ofString());
    }

    JsonNode ok(HttpResponse<String> r, int status) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(status);
        return read(r);
    }

    /** A Tier 1 customer (sample verification) with the test PIN, signed in on the web. */
    Session verified(String username) throws Exception {
        var s = customer(username, username.toUpperCase());
        post("/api/v1/customer/verification-applications", s, "{\"requestId\":\"" + UUID.randomUUID()
                + "\",\"targetTier\":\"TIER_1\",\"fixture\":\"DEMO-ID-01\"}", null);
        return s;
    }

    String phone(String username) throws Exception {
        admin("DELETE FROM throttle.slot");
        var body = json.createObjectNode().put("username", username).put("password", passwords.get(username)).put("deviceName", "Phone");
        var r = client.send(app("/sessions").header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))).build(), HttpResponse.BodyHandlers.ofString());
        return ok(r, 201).get("accessToken").asString();
    }

    static String pin(String value) { return "{\"pin\":\"" + value + "\"}"; }

    // ---- transfers -------------------------------------------------------------------------

    @Test
    void aPhoneTransferNeedsThePinAndMovesMoneyOnce() throws Exception {
        var ada = verified("m84_ada");
        var ben = verified("m84_ben");
        String token = phone("m84_ada");
        long before = balance(ada);

        var review = ok(appPost("/transfer-intents",
                "{\"recipientAccountNumber\":\"" + accountNumber(ben) + "\",\"amountKobo\":150000}", token, null), 201);
        assertThat(review.get("recipientName").asString()).isEqualTo("M84_BEN");
        assertThat(review.get("feeKobo").asLong()).isZero();
        String intent = review.get("intentId").asString();
        String confirm = "/transfer-intents/" + intent + "/confirm";
        String key = UUID.randomUUID().toString();

        // Exactly one key and exactly {"pin"}: no key, no body, a passkey or extra fields are refused unread.
        assertThat(appPost(confirm, pin(PIN), token, null).statusCode()).isEqualTo(400);
        assertThat(appPost(confirm, null, token, key).statusCode()).isEqualTo(400);
        assertThat(appPost(confirm, "{\"passkey\":{}}", token, key).statusCode()).isEqualTo(400);
        assertThat(appPost(confirm, "{\"pin\":\"" + PIN + "\",\"x\":1}", token, key).statusCode()).isEqualTo(400);
        assertThat(appPost(confirm, "{\"pin\":284716}", token, key).statusCode()).isEqualTo(400);
        assertThat(appPost(confirm, pin(PIN), token, "not-a-uuid").statusCode()).isEqualTo(400);

        // A wrong PIN counts as an attempt and sends nothing.
        var wrong = ok(appPost(confirm, pin("903172"), token, key), 403);
        assertThat(wrong.get("code").asString()).isEqualTo("INVALID_PIN");
        assertThat(wrong.get("attemptsRemaining").asInt()).isEqualTo(4);
        assertThat(balance(ada)).isEqualTo(before);

        // The right PIN posts it; the same key again answers with the same receipt and moves nothing.
        var posted = ok(appPost(confirm, pin(PIN), token, key), 201);
        assertThat(posted.get("state").asString()).isEqualTo("POSTED");
        var replay = ok(appPost(confirm, pin(PIN), token, key), 200);
        assertThat(replay.get("id").asString()).isEqualTo(posted.get("id").asString());
        assertThat(balance(ada)).isEqualTo(before - 150_000);
        assertThat(balance(ben)).isEqualTo(10_000_000 + 150_000);

        // The web sees the same payment, and the phone's statement equals the web's.
        var webReceipt = ok(get("/api/v1/customer/payments/" + posted.get("id").asString(), ada.cookie()), 200);
        assertThat(webReceipt).isEqualTo(posted);
        assertThat(ok(appGet("/statement", token), 200)).isEqualTo(ok(get("/api/v1/customer/statement", ada.cookie()), 200));
        assertThat(adminLong("SELECT count(*) FROM payments.ledger_issue")).isZero();

        // A new key on a used review is a conflict, never a second payment.
        assertThat(appPost(confirm, pin(PIN), token, UUID.randomUUID().toString()).statusCode()).isEqualTo(409);
        assertThat(balance(ada)).isEqualTo(before - 150_000);
    }

    @Test
    void phoneMoneyKeepsTheWebsLimitsAndRefusals() throws Exception {
        var cy = verified("m84_cy");
        var dee = verified("m84_dee");
        String token = phone("m84_cy");

        // Unknown and own account numbers are refused as on the web.
        assertThat(appPost("/transfer-intents", "{\"recipientAccountNumber\":\"0000000001\",\"amountKobo\":100}", token, null)
                .statusCode()).isEqualTo(404);
        var self = ok(appPost("/transfer-intents", "{\"recipientAccountNumber\":\"" + accountNumber(cy) + "\",\"amountKobo\":100}",
                token, null), 422);
        assertThat(self.get("code").asString()).isEqualTo("SELF_TRANSFER");

        // More than the wallet holds is declined by Java, with nothing moved.
        String intent = ok(appPost("/transfer-intents",
                "{\"recipientAccountNumber\":\"" + accountNumber(dee) + "\",\"amountKobo\":90000000}", token, null), 201)
                .get("intentId").asString();
        var declined = ok(appPost("/transfer-intents/" + intent + "/confirm", pin(PIN), token, UUID.randomUUID().toString()), 422);
        assertThat(declined.get("state").asString()).isEqualTo("DECLINED");
        assertThat(balance(cy)).isEqualTo(10_000_000);

        // Frozen outgoing payments stop the phone too.
        ok(post("/api/v1/customer/security/freeze", cy, null, null), 200);
        String second = ok(appPost("/transfer-intents",
                "{\"recipientAccountNumber\":\"" + accountNumber(dee) + "\",\"amountKobo\":100}", token, null), 201).get("intentId").asString();
        var frozen = ok(appPost("/transfer-intents/" + second + "/confirm", pin(PIN), token, UUID.randomUUID().toString()), 423);
        assertThat(frozen.get("code").asString()).isEqualTo("FROZEN");

        // Browser proofs stay off the app routes, and the web confirm still refuses a bearer token.
        var withCookie = app("/transfer-intents/" + second + "/confirm").header("Authorization", "Bearer " + token)
                .header("Cookie", cy.cookie()).header("Idempotency-Key", UUID.randomUUID().toString())
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(pin(PIN)));
        assertThat(client.send(withCookie.build(), HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(403);
        assertThat(balance(cy)).isEqualTo(10_000_000);
    }

    @Test
    void withoutAPinThePhoneIsAskedToCreateOneOnTheWeb() throws Exception {
        customerWithoutPin("m84_eve", "Eve");
        var fay = verified("m84_fay");
        setTier("m84_eve", "TIER_1");
        String token = phone("m84_eve");
        String intent = ok(appPost("/transfer-intents",
                "{\"recipientAccountNumber\":\"" + accountNumber(fay) + "\",\"amountKobo\":100}", token, null), 201).get("intentId").asString();
        var refused = ok(appPost("/transfer-intents/" + intent + "/confirm", pin(PIN), token, UUID.randomUUID().toString()), 428);
        assertThat(refused.get("code").asString()).isEqualTo("PIN_SETUP_REQUIRED");
    }

    // ---- bills -----------------------------------------------------------------------------

    @Test
    void aPhoneBillPaysOnceWithThePin() throws Exception {
        var gil = verified("m84_gil");
        String token = phone("m84_gil");
        assertThat(ok(appGet("/billers", token), 200)).isEqualTo(ok(get("/api/v1/customer/billers", gil.cookie()), 200));

        var review = ok(appPost("/bill-intents", "{\"meterNumber\":\"ZKM-1000-0001\",\"amountKobo\":500000}", token, null), 201);
        assertThat(review.get("holder").asString()).isEqualTo("Sample Household A");
        String confirm = "/bill-intents/" + review.get("intentId").asString() + "/confirm";
        String key = UUID.randomUUID().toString();
        assertThat(ok(appPost(confirm, pin("903172"), token, key), 403).get("code").asString()).isEqualTo("INVALID_PIN");
        assertThat(balance(gil)).isEqualTo(10_000_000);

        var paid = ok(appPost(confirm, pin(PIN), token, key), 201);
        assertThat(paid.get("state").asString()).isEqualTo("POSTED");
        var replay = ok(appPost(confirm, pin(PIN), token, key), 200);
        assertThat(replay.get("token").asString()).isEqualTo(paid.get("token").asString());
        assertThat(balance(gil)).isEqualTo(9_500_000);

        String id = paid.get("id").asString();
        assertThat(ok(appGet("/bills/" + id, token), 200)).isEqualTo(ok(get("/api/v1/customer/bills/" + id, gil.cookie()), 200));
        assertThat(appGet("/bills/not-a-uuid", token).statusCode()).isEqualTo(400);
        assertThat(appGet("/bills/" + UUID.randomUUID(), token).statusCode()).isEqualTo(404);
        assertThat(ok(appGet("/beneficiaries", token), 200)).isEqualTo(ok(get("/api/v1/customer/beneficiaries", gil.cookie()), 200));
        assertThat(adminLong("SELECT count(*) FROM payments.ledger_issue")).isZero();
    }
}
