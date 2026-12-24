package ng.zubekobo.core;

import java.net.http.HttpResponse;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;

/** Phase C: Verify Tier 2 and Tier 3, simulated review, history and notices. T26 and N08. */
// A short but real review delay, so "only one open application" is tested while one is certainly open.
@TestPropertySource(properties = {"zubekobo.verify.review-delay-seconds=2", "zubekobo.verify.review-poll-ms=200"})
class VerifyUpgradeHttpTests extends CustomerHttpTest {

    HttpResponse<String> apply(Session s, String target, String fixture, String extra, UUID key) throws Exception {
        var body = json.createObjectNode().put("requestId", key.toString()).put("targetTier", target).put("fixture", fixture);
        if (extra != null) body.put("extraFixture", extra);
        return post("/api/v1/customer/verification-applications", s, json.writeValueAsString(body), null);
    }

    String outcome(HttpResponse<String> r) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return read(r).get("outcome").asString();
    }

    JsonNode status(Session s) throws Exception {
        var r = get("/api/v1/customer/verification", s.cookie());
        assertThat(r.statusCode()).isEqualTo(200);
        return read(r);
    }

    String tier(Session s) throws Exception { return status(s).get("tier").asString(); }

    /** Waits for the simulated reviewer to decide an application that is in review. */
    JsonNode decided(Session s, UUID key, String target, String fixture, String extra) throws Exception {
        for (int i = 0; i < 150; i++) {
            var r = apply(s, target, fixture, extra, key);
            var data = read(r);
            if (!"IN_REVIEW".equals(data.get("outcome").asString())) return data;
            Thread.sleep(100);
        }
        throw new AssertionError("Simulated review did not finish");
    }

    @Test
    void tier2NeedsTheSelfieStepAndNeverAnImage() throws Exception {
        var amaka = customer("c_amaka", "Amaka C");
        assertThat(apply(amaka, "TIER_2", "DEMO-SELFIE-01", null, UUID.randomUUID()).statusCode()).isEqualTo(422);
        assertThat(outcome(apply(amaka, "TIER_1", "DEMO-ID-01", null, UUID.randomUUID()))).isEqualTo("APPROVED");

        var next = status(amaka);
        assertThat(next.get("nextTier").asString()).isEqualTo("TIER_2");
        assertThat(next.get("fixtures").size()).isEqualTo(3);
        assertThat(next.get("fixtures").get(0).get("kind").asString()).isEqualTo("SELFIE");

        var dark = apply(amaka, "TIER_2", "DEMO-SELFIE-02", null, UUID.randomUUID());
        assertThat(outcome(dark)).isEqualTo("REJECTED");
        assertThat(read(dark).get("reason").asString()).isEqualTo("POOR_QUALITY");
        assertThat(tier(amaka)).isEqualTo("TIER_1");

        // The camera step sends only its step code. An image field is refused as unknown input.
        assertThat(post("/api/v1/customer/verification-applications", amaka, "{\"requestId\":\"" + UUID.randomUUID()
                + "\",\"targetTier\":\"TIER_2\",\"fixture\":\"DEMO-SELFIE-00\",\"image\":\"data:image/png;base64,AAAA\"}",
                null).statusCode()).isEqualTo(400);
        assertThat(apply(amaka, "TIER_2", "DEMO-SELFIE-00", "DEMO-BILL-01", UUID.randomUUID()).statusCode()).isEqualTo(422);
        assertThat(apply(amaka, "TIER_2", "DEMO-ID-01", null, UUID.randomUUID()).statusCode()).isEqualTo(422);
        assertThat(outcome(apply(amaka, "TIER_2", "DEMO-SELFIE-00", null, UUID.randomUUID()))).isEqualTo("APPROVED");
        assertThat(tier(amaka)).isEqualTo("TIER_2");

        var limits = read(get("/api/v1/customer/limits", amaka.cookie()));
        assertThat(limits.get("perPaymentKobo").asLong()).isEqualTo(10_000_000);
        assertThat(limits.get("dailyKobo").asLong()).isEqualTo(20_000_000);
        assertThat(adminLong("SELECT count(*) FROM verify.event e JOIN identity.customer_profile p "
                + "ON p.customer_id=e.customer_id WHERE p.username='c_amaka' AND e.kind='APPROVED'")).isEqualTo(2);
        // No column anywhere in verify can hold image or document content.
        assertThat(adminLong("SELECT count(*) FROM information_schema.columns WHERE table_schema='verify' "
                + "AND data_type IN ('bytea','json','jsonb','xml')")).isZero();
    }

    @Test
    void tier3GoesToSimulatedReviewAndKeepsTheOldTierUntilApproved() throws Exception {
        var bayo = customer("c_bayo", "Bayo C");
        outcome(apply(bayo, "TIER_1", "DEMO-ID-01", null, UUID.randomUUID()));
        outcome(apply(bayo, "TIER_2", "DEMO-SELFIE-01", null, UUID.randomUUID()));
        assertThat(status(bayo).get("fixtures").size()).isEqualTo(5);

        // Address and bill must be the right kinds.
        assertThat(apply(bayo, "TIER_3", "DEMO-BILL-01", "DEMO-ADDR-01", UUID.randomUUID()).statusCode()).isEqualTo(422);
        assertThat(apply(bayo, "TIER_3", "DEMO-ADDR-01", null, UUID.randomUUID()).statusCode()).isEqualTo(422);

        var stale = UUID.randomUUID();
        var submitted = apply(bayo, "TIER_3", "DEMO-ADDR-01", "DEMO-BILL-02", stale);
        assertThat(outcome(submitted)).isEqualTo("IN_REVIEW");
        // Only one open application at a time.
        var second = apply(bayo, "TIER_3", "DEMO-ADDR-01", "DEMO-BILL-01", UUID.randomUUID());
        assertThat(second.statusCode()).isEqualTo(409);
        assertThat(read(second).get("code").asString()).isEqualTo("APPLICATION_OPEN");
        var rejected = decided(bayo, stale, "TIER_3", "DEMO-ADDR-01", "DEMO-BILL-02");
        assertThat(rejected.get("outcome").asString()).isEqualTo("REJECTED");
        assertThat(rejected.get("reason").asString()).isEqualTo("STALE_DOCUMENT");
        assertThat(tier(bayo)).isEqualTo("TIER_2");

        var mismatch = UUID.randomUUID();
        apply(bayo, "TIER_3", "DEMO-ADDR-02", "DEMO-BILL-01", mismatch);
        assertThat(decided(bayo, mismatch, "TIER_3", "DEMO-ADDR-02", "DEMO-BILL-01").get("reason").asString())
                .isEqualTo("ADDRESS_MISMATCH");

        var good = UUID.randomUUID();
        apply(bayo, "TIER_3", "DEMO-ADDR-01", "DEMO-BILL-01", good);
        assertThat(decided(bayo, good, "TIER_3", "DEMO-ADDR-01", "DEMO-BILL-01").get("outcome").asString())
                .isEqualTo("APPROVED");
        var top = status(bayo);
        assertThat(top.get("tier").asString()).isEqualTo("TIER_3");
        assertThat(top.get("nextTier").isNull()).isTrue();
        assertThat(top.get("fixtures").size()).isZero();
        assertThat(apply(bayo, "TIER_3", "DEMO-ADDR-01", "DEMO-BILL-01", UUID.randomUUID()).statusCode()).isEqualTo(422);
        assertThat(read(get("/api/v1/customer/limits", bayo.cookie())).get("perPaymentKobo").asLong())
                .isEqualTo(50_000_000);
    }

    @Test
    void onlyTheAccountPageMayAskForTheCamera() throws Exception {
        assertThat(get("/", null).headers().firstValue("Permissions-Policy").orElse(""))
                .contains("camera=(self)").contains("microphone=()");
        assertThat(get("/wallet.html", null).headers().firstValue("Permissions-Policy").orElse(""))
                .contains("camera=()");
    }

    // M6 (ZAP): a refused write to a page, or to an unknown path, never starts a server session.
    @Test
    void aRefusedPageWriteCreatesNoSession() throws Exception {
        for (String path : new String[] {"/", "/classic", "/wallet.html", "/command.html", "/login", "/no-such-page"}) {
            var request = java.net.http.HttpRequest.newBuilder(java.net.URI.create(origin() + path))
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .POST(java.net.http.HttpRequest.BodyPublishers.ofString("username=a&password=b")).build();
            var response = client.send(request, HttpResponse.BodyHandlers.ofString());
            assertThat(response.statusCode()).as(path).isEqualTo(403);
            assertThat(response.headers().allValues("Set-Cookie")).as(path).isEmpty();
        }
    }

    @Test
    void everyPageIsIsolatedFromOtherOrigins() throws Exception {
        for (String path : new String[] {"/", "/classic", "/wallet.html"}) {
            var headers = get(path, null).headers();
            assertThat(headers.firstValue("Cross-Origin-Opener-Policy").orElse("")).as(path).isEqualTo("same-origin");
            assertThat(headers.firstValue("Cross-Origin-Embedder-Policy").orElse("")).as(path).isEqualTo("require-corp");
            assertThat(headers.firstValue("Cross-Origin-Resource-Policy").orElse("")).as(path).isEqualTo("same-origin");
        }
    }

    @Test
    void historyAndNoticesBelongToTheirOwner() throws Exception {
        var chika = customer("c_chika", "Chika C");
        var dayo = customer("c_dayo", "Dayo C");
        outcome(apply(chika, "TIER_1", "DEMO-ID-02", null, UUID.randomUUID()));
        outcome(apply(chika, "TIER_1", "DEMO-ID-01", null, UUID.randomUUID()));

        var history = read(get("/api/v1/customer/verification/history", chika.cookie())).get("items");
        assertThat(history.size()).isEqualTo(5);  // created, submitted, rejected, submitted, approved
        assertThat(history.get(0).get("kind").asString()).isEqualTo("APPROVED");
        assertThat(history.get(history.size() - 1).get("kind").asString()).isEqualTo("CREATED");
        assertThat(history.get(2).get("reason").asString()).isEqualTo("NAME_MISMATCH");
        assertThat(history.get(1).get("fixture").asString()).contains("Sample identity A");
        assertThat(read(get("/api/v1/customer/verification/history", dayo.cookie())).get("items").size()).isOne();
        assertThat(get("/api/v1/customer/verification/history", null).statusCode()).isEqualTo(401);

        var notices = status(chika).get("notices");
        assertThat(notices.size()).isEqualTo(2);
        String newest = notices.get(0).get("id").asString();
        assertThat(notices.get(0).get("outcome").asString()).isEqualTo("APPROVED");
        // Another customer cannot dismiss Chika's notice.
        assertThat(post("/api/v1/customer/verification/notices/" + newest + "/read", dayo, null, null).statusCode())
                .isEqualTo(404);
        assertThat(post("/api/v1/customer/verification/notices/" + newest + "/read", chika, null, null).statusCode())
                .isEqualTo(204);
        assertThat(status(chika).get("notices").size()).isOne();
        assertThat(status(dayo).get("notices").size()).isZero();
    }
}
