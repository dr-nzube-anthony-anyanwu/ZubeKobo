package ng.zubekobo.core;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * M8.3: the app's own routes (T24, first part). One customer identity, many separately revocable phones;
 * native routes refuse browser credentials and browser routes refuse bearer tokens; refresh tokens rotate
 * and a reused one ends the device; every web session control reaches phones; no token is stored raw.
 */
@TestPropertySource(properties = "zubekobo.app.enabled=true")
class NativeAppHttpTests extends CustomerHttpTest {
    record App(String access, String refresh, String deviceId) {}

    HttpRequest.Builder app(String path) {
        return HttpRequest.newBuilder(URI.create(origin() + "/api/v1/app" + path)).timeout(Duration.ofSeconds(30));
    }

    HttpResponse<String> send(HttpRequest.Builder request) throws Exception {
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    HttpResponse<String> appPost(String path, String body, String bearer) throws Exception {
        var r = app(path);
        if (bearer != null) r.header("Authorization", "Bearer " + bearer);
        if (body == null) r.POST(HttpRequest.BodyPublishers.noBody());
        else r.header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body));
        return send(r);
    }

    HttpResponse<String> appGet(String path, String bearer) throws Exception {
        var r = app(path).GET();
        if (bearer != null) r.header("Authorization", "Bearer " + bearer);
        return send(r);
    }

    JsonNode ok(HttpResponse<String> r, int status) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(status);
        return r.body().isEmpty() ? null : read(r);
    }

    App signInApp(String username, String device) throws Exception {
        admin("DELETE FROM throttle.slot");
        var body = json.createObjectNode().put("username", username).put("password", passwords.get(username)).put("deviceName", device);
        var issued = ok(appPost("/sessions", json.writeValueAsString(body), null), 201);
        return new App(issued.get("accessToken").asString(), issued.get("refreshToken").asString(), issued.get("deviceId").asString());
    }

    App refresh(App from) throws Exception {
        var issued = ok(appPost("/sessions/refresh", "{\"refreshToken\":\"" + from.refresh() + "\"}", null), 200);
        return new App(issued.get("accessToken").asString(), issued.get("refreshToken").asString(), issued.get("deviceId").asString());
    }

    int refreshStatus(App app) throws Exception {
        return appPost("/sessions/refresh", "{\"refreshToken\":\"" + app.refresh() + "\"}", null).statusCode();
    }

    @Test
    void theSameCustomerSeesTheSameWalletOnWebAndPhone() throws Exception {
        var web = customer("app_same", "Same Customer");
        var phone = signInApp("app_same", "Ada's Galaxy");

        var webMe = ok(get("/api/v1/customer/me", web.cookie()), 200);
        var appMe = ok(appGet("/me", phone.access()), 200);
        assertThat(appMe.get("displayName").asString()).isEqualTo("Same Customer");
        assertThat(appMe.get("wallet")).isEqualTo(webMe.get("wallet"));
        assertThat(appMe.has("csrfToken")).isFalse();
        assertThat(ok(appGet("/limits", phone.access()), 200)).isEqualTo(ok(get("/api/v1/customer/limits", web.cookie()), 200));

        var devices = ok(appGet("/devices", phone.access()), 200).get("items");
        assertThat(devices.size()).isEqualTo(1);
        assertThat(devices.get(0).get("label").asString()).isEqualTo("Ada's Galaxy");
        assertThat(devices.get(0).get("current").asBoolean()).isTrue();

        // The phone shows in the web Security Centre like any other sign-in.
        var sessions = ok(get("/api/v1/customer/security", web.cookie()), 200).get("sessions").toString();
        assertThat(sessions).contains("ZubeKobo app · Ada's Galaxy");
    }

    @Test
    void activitySavingsAndInsightsMatchTheWebExactly() throws Exception {
        var web = customer("app_records", "Records");
        var goal = ok(post("/api/v1/customer/savings", web, "{\"name\":\"New laptop\",\"targetKobo\":10000000}", null), 201);
        String goalId = goal.get("id").asString();
        ok(post("/api/v1/customer/savings/" + goalId + "/deposits", web, "{\"amountKobo\":2500000}",
                java.util.UUID.randomUUID().toString()), 201);
        var phone = signInApp("app_records", "Phone");

        var webSavings = ok(get("/api/v1/customer/savings", web.cookie()), 200);
        var appSavings = ok(appGet("/savings", phone.access()), 200);
        assertThat(appSavings).isEqualTo(webSavings);
        assertThat(appSavings.get("goals").get(0).get("balanceKobo").asLong()).isEqualTo(2_500_000);

        var webStatement = ok(get("/api/v1/customer/statement", web.cookie()), 200);
        assertThat(ok(appGet("/statement", phone.access()), 200)).isEqualTo(webStatement);
        assertThat(webStatement.get("items").size()).isGreaterThanOrEqualTo(2); // opening credit and the deposit
        assertThat(ok(appGet("/statement?group=SAVINGS&limit=5", phone.access()), 200))
                .isEqualTo(ok(get("/api/v1/customer/statement?group=SAVINGS&limit=5", web.cookie()), 200));

        assertThat(ok(appGet("/insights", phone.access()), 200)).isEqualTo(ok(get("/api/v1/customer/insights", web.cookie()), 200));

        // The same checks refuse the same bad parameters; other app routes still refuse any query string.
        assertThat(appGet("/statement?limit=500", phone.access()).statusCode()).isEqualTo(400);
        assertThat(appGet("/statement?nope=1", phone.access()).statusCode()).isEqualTo(400);
        assertThat(appGet("/insights?month=2001-01", phone.access()).statusCode()).isEqualTo(400);
        assertThat(appGet("/savings?x=1", phone.access()).statusCode()).isEqualTo(400);
        // And none of them answer without a live session.
        assertThat(appGet("/statement", null).statusCode()).isEqualTo(401);
        assertThat(appPost("/sessions/logout", null, phone.access()).statusCode()).isEqualTo(204);
        assertThat(appGet("/savings", phone.access()).statusCode()).isEqualTo(401);
        assertThat(appGet("/insights", phone.access()).statusCode()).isEqualTo(401);
    }

    @Test
    void accessLastsFifteenMinutesAndRefreshThirtyDays() throws Exception {
        customer("app_times", "Times");
        admin("DELETE FROM throttle.slot");
        var body = json.createObjectNode().put("username", "app_times").put("password", passwords.get("app_times")).put("deviceName", "Phone");
        var issued = ok(appPost("/sessions", json.writeValueAsString(body), null), 201);
        Instant now = Instant.now();
        assertThat(Instant.parse(issued.get("accessExpiresAt").asString())).isBetween(now.plusSeconds(14 * 60), now.plusSeconds(15 * 60 + 5));
        assertThat(Instant.parse(issued.get("refreshExpiresAt").asString()))
                .isBetween(now.plusSeconds(30L * 86400 - 60), now.plusSeconds(30L * 86400 + 5));
    }

    @Test
    void nativeRoutesRefuseBrowserCredentialsAndBrowserRoutesRefuseBearerTokens() throws Exception {
        var web = customer("app_walls", "Walls");
        var phone = signInApp("app_walls", "Phone");
        // A browser's cookie, Origin or CSRF proof is refused on the app routes, even beside a valid token.
        assertThat(send(app("/me").GET().header("Authorization", "Bearer " + phone.access()).header("Cookie", web.cookie())).statusCode())
                .isEqualTo(403);
        assertThat(send(app("/me").GET().header("Authorization", "Bearer " + phone.access()).header("Origin", origin())).statusCode())
                .isEqualTo(403);
        assertThat(send(app("/me").GET().header("Authorization", "Bearer " + phone.access()).header("X-CSRF-Token", web.csrf()))
                .statusCode()).isEqualTo(403);
        assertThat(appGet("/me", null).statusCode()).isEqualTo(401);
        assertThat(send(app("/me").GET().header("Authorization", "Basic " + phone.access())).statusCode()).isEqualTo(401);
        assertThat(send(app("/me").GET().header("Authorization", "Bearer " + phone.access())
                .header("Authorization", "Bearer " + phone.access())).statusCode()).isEqualTo(401);
        // The web's own sign-in route is not reachable with app credentials, and browser routes refuse bearer tokens.
        var bearerOnWeb = HttpRequest.newBuilder(URI.create(origin() + "/api/v1/customer/me")).GET()
                .header("Authorization", "Bearer " + phone.access()).header("Cookie", web.cookie());
        assertThat(send(bearerOnWeb).statusCode()).isEqualTo(403);
        var writeWithBearer = HttpRequest.newBuilder(URI.create(origin() + "/api/v1/customer/logout"))
                .header("Origin", origin()).header("Cookie", web.cookie()).header("X-CSRF-Token", web.csrf())
                .header("Authorization", "Bearer " + phone.access()).POST(HttpRequest.BodyPublishers.noBody());
        assertThat(send(writeWithBearer).statusCode()).isEqualTo(403);
        assertThat(get("/api/v1/customer/me", web.cookie()).statusCode()).isEqualTo(200);
        // Unknown routes and query strings are refused.
        assertThat(appGet("/payments", phone.access()).statusCode()).isIn(401, 403, 404);
        assertThat(appGet("/me?x=1", phone.access()).statusCode()).isEqualTo(400);
    }

    @Test
    void signInRefusesWrongPasswordsAndOddDeviceNames() throws Exception {
        customer("app_refuse", "Refuse");
        admin("DELETE FROM throttle.slot");
        var wrong = ok(appPost("/sessions", "{\"username\":\"app_refuse\",\"password\":\"not the password at all\",\"deviceName\":\"Phone\"}",
                null), 401);
        assertThat(wrong.get("code").asString()).isEqualTo("LOGIN_FAILED");
        var unknown = ok(appPost("/sessions", "{\"username\":\"nobody_here\",\"password\":\"not the password at all\",\"deviceName\":\"Phone\"}",
                null), 401);
        assertThat(unknown.get("code").asString()).isEqualTo("LOGIN_FAILED");
        for (String name : new String[] {"", "   ", "x".repeat(41), "Phone\u0000", "<script>"}) {
            var body = json.createObjectNode().put("username", "app_refuse").put("password", passwords.get("app_refuse")).put("deviceName", name);
            assertThat(appPost("/sessions", json.writeValueAsString(body), null).statusCode()).as(name).isEqualTo(422);
        }
        assertThat(appPost("/sessions", "{\"username\":\"app_refuse\",\"password\":\"x\"}", null).statusCode()).isEqualTo(400);
    }

    @Test
    void refreshRotatesOnceAndAReusedTokenEndsTheDevice() throws Exception {
        customer("app_rotate", "Rotate");
        var first = signInApp("app_rotate", "Phone");
        var second = refresh(first);
        assertThat(second.deviceId()).isEqualTo(first.deviceId());
        assertThat(second.access()).isNotEqualTo(first.access());
        assertThat(second.refresh()).isNotEqualTo(first.refresh());
        assertThat(appGet("/me", second.access()).statusCode()).isEqualTo(200);
        var third = refresh(second);

        // Someone presents an old refresh token: the whole device is signed out, including the newest tokens.
        assertThat(refreshStatus(first)).isEqualTo(401);
        assertThat(appGet("/me", third.access()).statusCode()).isEqualTo(401);
        assertThat(refreshStatus(third)).isEqualTo(401);
        assertThat(appPost("/sessions/refresh", "{\"refreshToken\":\"not-a-token\"}", null).statusCode()).isEqualTo(401);
    }

    @Test
    void revokingAPhoneDeniesItsNextCallWhileTheWebLoginContinues() throws Exception {
        var web = customer("app_revoke", "Revoke");
        var a = signInApp("app_revoke", "Phone A");
        var b = signInApp("app_revoke", "Phone B");
        assertThat(ok(appGet("/devices", a.access()), 200).get("items").size()).isEqualTo(2);

        ok(appPost("/devices/" + b.deviceId() + "/revoke", null, a.access()), 200);
        assertThat(appGet("/me", b.access()).statusCode()).isEqualTo(401);
        assertThat(refreshStatus(b)).isEqualTo(401);
        assertThat(appGet("/me", a.access()).statusCode()).isEqualTo(200);
        assertThat(get("/api/v1/customer/me", web.cookie()).statusCode()).isEqualTo(200);
        // Not theirs, already ended, or malformed.
        assertThat(appPost("/devices/" + b.deviceId() + "/revoke", null, a.access()).statusCode()).isEqualTo(404);
        assertThat(appPost("/devices/not-an-id/revoke", null, a.access()).statusCode()).isEqualTo(400);

        // Ending the phone's session from the web Security Centre ends the phone, so its refresh token is useless.
        var sessions = ok(get("/api/v1/customer/security", web.cookie()), 200).get("sessions");
        String appSession = null;
        for (var s : sessions) if (s.get("label").asString().contains("Phone A")) appSession = s.get("id").asString();
        assertThat(appSession).isNotNull();
        assertThat(raw("/api/v1/customer/security/sessions/" + appSession + "/revoke", web, null, null).statusCode()).isEqualTo(204);
        assertThat(appGet("/me", a.access()).statusCode()).isEqualTo(401);
        assertThat(refreshStatus(a)).isEqualTo(401);
        assertThat(get("/api/v1/customer/me", web.cookie()).statusCode()).isEqualTo(200);
    }

    @Test
    void signingOutEverywhereOrOnThePhoneEndsIt() throws Exception {
        var web = customer("app_everywhere", "Everywhere");
        var phone = signInApp("app_everywhere", "Phone");
        assertThat(raw("/api/v1/customer/security/sign-out-everywhere", web, null, null).statusCode()).isEqualTo(204);
        assertThat(appGet("/me", phone.access()).statusCode()).isEqualTo(401);
        assertThat(refreshStatus(phone)).isEqualTo(401);

        var again = signInApp("app_everywhere", "Phone");
        assertThat(appPost("/sessions/logout", null, again.access()).statusCode()).isEqualTo(204);
        assertThat(appGet("/me", again.access()).statusCode()).isEqualTo(401);
        assertThat(refreshStatus(again)).isEqualTo(401);
        // Signing out twice, or with a dead token, still answers 204.
        assertThat(appPost("/sessions/logout", null, again.access()).statusCode()).isEqualTo(204);
    }

    @Test
    void aSixthPhoneSignsOutTheOneUnusedLongest() throws Exception {
        customer("app_five", "Five");
        var oldest = signInApp("app_five", "Phone 1");
        App latest = null;
        for (int i = 2; i <= 6; i++) latest = signInApp("app_five", "Phone " + i);
        assertThat(ok(appGet("/devices", latest.access()), 200).get("items").size()).isEqualTo(5);
        assertThat(appGet("/me", oldest.access()).statusCode()).isEqualTo(401);
        assertThat(refreshStatus(oldest)).isEqualTo(401);
    }

    @Test
    void tokensAreNeverStoredAsTheyWereIssued() throws Exception {
        customer("app_digest", "Digest");
        var phone = signInApp("app_digest", "Phone");
        var next = refresh(phone);
        for (String token : new String[] {phone.access(), phone.refresh(), next.access(), next.refresh()}) {
            assertThat(TypedVerifyHttpTests.rowsContaining(token)).isZero();
        }
    }
}
