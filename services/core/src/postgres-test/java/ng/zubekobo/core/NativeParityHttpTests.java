package ng.zubekobo.core;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * M8.5: everything the website does, from the phone (T24, third part). The app routes hand a checked
 * bearer session to the web's own handlers, so answers match the web exactly; approvals take the PIN only;
 * registration needs no browser proof but keeps the web's rules; the browser walls still stand.
 */
@TestPropertySource(properties = "zubekobo.app.enabled=true")
class NativeParityHttpTests extends CustomerHttpTest {
    HttpRequest.Builder app(String path) {
        return HttpRequest.newBuilder(URI.create(origin() + "/api/v1/app" + path)).timeout(Duration.ofSeconds(30));
    }

    HttpResponse<String> appPost(String path, String body, String bearer, String key) throws Exception {
        var r = app(path);
        if (bearer != null) r.header("Authorization", "Bearer " + bearer);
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
        return r.body().isEmpty() ? null : read(r);
    }

    String phone(String username) throws Exception {
        admin("DELETE FROM throttle.slot");
        var body = json.createObjectNode().put("username", username).put("password", passwords.get(username)).put("deviceName", "Phone");
        return ok(appPost("/sessions", json.writeValueAsString(body), null, null), 201).get("accessToken").asString();
    }

    static String key() { return UUID.randomUUID().toString(); }

    static String withPin(String body) { return body == null ? "{\"pin\":\"" + PIN + "\"}" : "{\"pin\":\"" + PIN + "\"," + body.substring(1); }

    @Test
    void anAccountMadeOnThePhoneSignsInAndSetsUpItsPinThere() throws Exception {
        admin("DELETE FROM throttle.signup_slot", "DELETE FROM throttle.slot");
        String password = "harbour violet kettle " + UUID.randomUUID().toString().substring(0, 8);
        var body = json.createObjectNode().put("requestId", key()).put("username", "p85_new").put("displayName", "New Phone")
                .put("password", password).put("simulationAccepted", true);
        ok(appPost("/registrations", json.writeValueAsString(body), null, null), 202);
        // A bearer token, a cookie or an Origin on registration is refused; so is a weak password.
        assertThat(appPost("/registrations", json.writeValueAsString(body), "x".repeat(43), null).statusCode()).isEqualTo(403);
        var weak = json.createObjectNode().put("requestId", key()).put("username", "p85_weak").put("displayName", "Weak")
                .put("password", "short").put("simulationAccepted", true);
        assertThat(appPost("/registrations", json.writeValueAsString(weak), null, null).statusCode()).isEqualTo(422);

        passwords.put("p85_new", password);
        String token = phone("p85_new");
        var security = ok(appGet("/security", token), 200);
        assertThat(security.get("pinSet").asBoolean()).isFalse();
        assertThat(security.get("passkeysAvailable").asBoolean()).isFalse();
        // A PIN needs a fresh password check, exactly as on the web.
        assertThat(ok(appPost("/security/pin", "{\"pin\":\"" + PIN + "\"}", token, null), 403).get("code").asString()).isEqualTo("REAUTH_REQUIRED");
        assertThat(ok(appPost("/security/reauth", "{\"password\":\"wrong wrong wrong wrong\"}", token, null), 403).get("code").asString())
                .isEqualTo("REAUTH_FAILED");
        admin("DELETE FROM throttle.slot");
        ok(appPost("/security/reauth", json.writeValueAsString(json.createObjectNode().put("password", password)), token, null), 200);
        ok(appPost("/security/pin", "{\"pin\":\"" + PIN + "\"}", token, null), 201);
        assertThat(ok(appGet("/security", token), 200).get("pinSet").asBoolean()).isTrue();

        // Typed fictional Verify from the phone; the status matches what the web shows.
        var apply = json.createObjectNode().put("requestId", key()).put("targetTier", "TIER_1");
        apply.putObject("practice").put("alias", "Demo-Phone").put("practiceCode", "ZK-NIN-4826");
        ok(appPost("/verification-applications", json.writeValueAsString(apply), token, null), 200);
        var web = signIn("p85_new", password);
        assertThat(ok(appGet("/verification", token), 200)).isEqualTo(ok(get("/api/v1/customer/verification", web.cookie()), 200));
        assertThat(ok(appGet("/verification/history", token), 200))
                .isEqualTo(ok(get("/api/v1/customer/verification/history", web.cookie()), 200));
    }

    @Test
    void savingsLoansRecipientsAndInboxWorkFromThePhone() throws Exception {
        var web = customer("p85_ada", "Ada");
        var ben = customer("p85_ben", "Ben");
        setTier("p85_ada", "TIER_2");
        String token = phone("p85_ada");

        // Savings: create, deposit with the PIN (once per key), history, withdraw, close.
        String goal = ok(appPost("/savings", "{\"name\":\"Rent\",\"targetKobo\":5000000}", token, null), 201).get("id").asString();
        String depositKey = key();
        assertThat(appPost("/savings/" + goal + "/deposits", "{\"amountKobo\":200000}", token, depositKey).statusCode()).isEqualTo(403);
        ok(appPost("/savings/" + goal + "/deposits", withPin("{\"amountKobo\":200000}"), token, depositKey), 201);
        ok(appPost("/savings/" + goal + "/deposits", withPin("{\"amountKobo\":200000}"), token, depositKey), 200);
        // Passkeys are for the website: a passkey proof from the phone is refused before anything else.
        assertThat(appPost("/savings/" + goal + "/deposits", "{\"amountKobo\":1,\"passkey\":{}}", token, key()).statusCode()).isEqualTo(400);
        assertThat(ok(appGet("/savings", token), 200).get("goals").get(0).get("balanceKobo").asLong()).isEqualTo(200_000);
        assertThat(ok(appGet("/savings/" + goal + "/history", token), 200))
                .isEqualTo(ok(get("/api/v1/customer/savings/" + goal + "/history", web.cookie()), 200));
        ok(appPost("/savings/" + goal + "/withdrawals", withPin("{\"amountKobo\":200000}"), token, key()), 201);
        ok(appPost("/savings/" + goal + "/close", null, token, null), 200);

        // Loans: a quote, acceptance with the PIN, a repayment with the PIN; the list matches the web.
        String quote = ok(appPost("/loan-quotes", "{\"principalKobo\":3000000,\"months\":3}", token, null), 201).get("id").asString();
        String loan = ok(appPost("/loan-quotes/" + quote + "/accept", withPin(null), token, key()), 201).get("loanId").asString();
        ok(appPost("/loans/" + loan + "/repayments", withPin("{\"amountKobo\":1000000}"), token, key()), 201);
        assertThat(ok(appGet("/loans", token), 200)).isEqualTo(ok(get("/api/v1/customer/loans", web.cookie()), 200));

        // Saved recipients: saving needs the PIN; removing does not.
        String recipient = ok(appPost("/beneficiaries", withPin("{\"accountNumber\":\"" + accountNumber(ben) + "\",\"nickname\":\"Ben\"}"),
                token, key()), 201).get("id").asString();
        assertThat(ok(appGet("/beneficiaries", token), 200).get("items").get(0).get("nickname").asString()).isEqualTo("Ben");
        ok(appPost("/beneficiaries/" + recipient + "/remove", null, token, null), 204);
        assertThat(ok(appGet("/beneficiaries", token), 200).get("items").size()).isZero();

        // Records: payments, held transfers, bills off, the statement period and the inbox match the web.
        assertThat(ok(appGet("/payments?limit=5", token), 200)).isEqualTo(ok(get("/api/v1/customer/payments?limit=5", web.cookie()), 200));
        assertThat(ok(appGet("/holds", token), 200)).isEqualTo(ok(get("/api/v1/customer/holds", web.cookie()), 200));
        String today = LocalDate.now(ZoneId.of("Africa/Lagos")).toString();
        // The same period, apart from the moment each copy was generated.
        var appPeriod = (tools.jackson.databind.node.ObjectNode) ok(appGet("/statement/period?from=" + today + "&to=" + today, token), 200);
        var webPeriod = (tools.jackson.databind.node.ObjectNode) ok(get("/api/v1/customer/statement/period?from=" + today + "&to=" + today, web.cookie()), 200);
        appPeriod.remove("generatedAt");
        webPeriod.remove("generatedAt");
        assertThat(appPeriod).isEqualTo(webPeriod);
        assertThat(ok(appGet("/inbox", token), 200)).isEqualTo(ok(get("/api/v1/customer/inbox", web.cookie()), 200));
        ok(appPost("/inbox/read-all", null, token, null), 200);
        assertThat(appGet("/payments?nope=1", token).statusCode()).isEqualTo(400);
        assertThat(appGet("/loans?x=1", token).statusCode()).isEqualTo(400);
        assertThat(adminLong("SELECT count(*) FROM payments.ledger_issue")).isZero();
    }

    @Test
    void theSecurityCentreWorksFromThePhoneAndSignOutEverywhereEndsIt() throws Exception {
        var web = customer("p85_cy", "Cy");
        String token = phone("p85_cy");
        var phoneView = ok(appGet("/security", token), 200);
        assertThat(phoneView.get("sessions").size()).isEqualTo(2);

        // Freeze needs nothing extra; unfreezing needs a fresh password check and the PIN.
        ok(appPost("/security/freeze", null, token, null), 200);
        assertThat(ok(appGet("/security", token), 200).get("frozen").asBoolean()).isTrue();
        assertThat(ok(appPost("/security/unfreeze", withPin(null), token, null), 403).get("code").asString()).isEqualTo("REAUTH_REQUIRED");
        admin("DELETE FROM throttle.slot");
        ok(appPost("/security/reauth", json.writeValueAsString(json.createObjectNode().put("password", passwords.get("p85_cy"))), token, null), 200);
        ok(appPost("/security/unfreeze", withPin(null), token, null), 200);
        ok(appPost("/security/pin/change", "{\"currentPin\":\"" + PIN + "\",\"newPin\":\"603918\"}", token, null), 200);

        // Browser credentials beside a valid token are still refused, and browser routes refuse the token.
        var withCookie = app("/security").header("Authorization", "Bearer " + token).header("Cookie", web.cookie()).GET();
        assertThat(client.send(withCookie.build(), HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(403);

        // Signing out everywhere from the phone ends the phone and the web login.
        ok(appPost("/security/sign-out-everywhere", null, token, null), 204);
        assertThat(appGet("/security", token).statusCode()).isEqualTo(401);
        assertThat(get("/api/v1/customer/me", web.cookie()).statusCode()).isEqualTo(401);
    }
}
