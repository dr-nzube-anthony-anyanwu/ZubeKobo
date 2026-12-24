package ng.zubekobo.core;

import java.net.http.HttpResponse;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Story v2: typed fictional entry beside the samples at every tier. All eight typed/sample sequences reach
 * Tier 3, formats are checked on the server, failures never raise limits and no typed value is kept anywhere.
 * Command is off here, so the labelled simulated reviewer decides Tier 3 (CommandHttpTests covers staff review).
 */
@TestPropertySource(properties = {"zubekobo.verify.review-delay-seconds=1", "zubekobo.verify.review-poll-ms=200"})
class TypedVerifyHttpTests extends CustomerHttpTest {
    static final String SENTINEL = "Qzsentinelvq";

    HttpResponse<String> sample(Session s, String target, String fixture, String extra, UUID key) throws Exception {
        var body = json.createObjectNode().put("requestId", key.toString()).put("targetTier", target).put("fixture", fixture);
        if (extra != null) body.put("extraFixture", extra);
        return post("/api/v1/customer/verification-applications", s, json.writeValueAsString(body), null);
    }

    HttpResponse<String> typed(Session s, String target, Map<String, String> facts, UUID key) throws Exception {
        var body = json.createObjectNode().put("requestId", key.toString()).put("targetTier", target);
        var practice = body.putObject("practice");
        facts.forEach(practice::put);
        return post("/api/v1/customer/verification-applications", s, json.writeValueAsString(body), null);
    }

    static Map<String, String> tier1(String code) { return Map.of("alias", "Demo-" + SENTINEL, "practiceCode", code); }

    static Map<String, String> tier2(String code, String selfie) {
        return Map.of("documentType", "PRACTICE_PASSPORT", "documentCode", code, "selfie", selfie);
    }

    static Map<String, String> tier3(String code) {
        return Map.of("unit", "14", "street", SENTINEL, "proofType", "WATER", "billCode", code);
    }

    JsonNode body(HttpResponse<String> r, int status) {
        assertThat(r.statusCode()).as(r.body()).isEqualTo(status);
        return read(r);
    }

    String tier(Session s) throws Exception { return body(get("/api/v1/customer/verification", s.cookie()), 200).get("tier").asString(); }

    long perPayment(Session s) throws Exception {
        return body(get("/api/v1/customer/limits", s.cookie()), 200).get("perPaymentKobo").asLong();
    }

    /** Replays a Tier 3 request until the simulated reviewer has decided it. */
    JsonNode decided(java.util.concurrent.Callable<HttpResponse<String>> replay) throws Exception {
        for (int i = 0; i < 150; i++) {
            var data = body(replay.call(), 200);
            if (!"IN_REVIEW".equals(data.get("outcome").asString())) return data;
            Thread.sleep(100);
        }
        throw new AssertionError("Simulated review did not finish");
    }

    @Test
    void everyTypedAndSampleSequenceReachesTier3() throws Exception {
        for (int path = 0; path < 8; path++) {
            boolean t1 = (path & 1) != 0, t2 = (path & 2) != 0, t3 = (path & 4) != 0;
            var s = customer("t_path" + path, "Path " + path);
            String label = "path " + path + " typed=" + t1 + "," + t2 + "," + t3;

            var one = t1 ? typed(s, "TIER_1", tier1("ZK-NIN-4826"), UUID.randomUUID())
                    : sample(s, "TIER_1", "DEMO-ID-01", null, UUID.randomUUID());
            assertThat(body(one, 200).get("outcome").asString()).as(label).isEqualTo("APPROVED");
            assertThat(perPayment(s)).as(label).isEqualTo(2_500_000);

            var two = t2 ? typed(s, "TIER_2", tier2("ZK-ID-3159", path % 3 == 0 ? "CAMERA" : "PORTRAIT_A"), UUID.randomUUID())
                    : sample(s, "TIER_2", "DEMO-SELFIE-01", null, UUID.randomUUID());
            assertThat(body(two, 200).get("outcome").asString()).as(label).isEqualTo("APPROVED");
            assertThat(perPayment(s)).as(label).isEqualTo(10_000_000);

            var key = UUID.randomUUID();
            java.util.concurrent.Callable<HttpResponse<String>> three = t3
                    ? () -> typed(s, "TIER_3", tier3("ZK-BILL-8041"), key)
                    : () -> sample(s, "TIER_3", "DEMO-ADDR-01", "DEMO-BILL-01", key);
            assertThat(body(three.call(), 200).get("outcome").asString()).as(label).isEqualTo("IN_REVIEW");
            // Tier 2 limits apply until a decision.
            assertThat(perPayment(s)).as(label).isEqualTo(10_000_000);
            assertThat(decided(three).get("outcome").asString()).as(label).isEqualTo("APPROVED");
            assertThat(tier(s)).as(label).isEqualTo("TIER_3");
            assertThat(perPayment(s)).as(label).isEqualTo(50_000_000);

            // History names the path taken, with labels only.
            var history = body(get("/api/v1/customer/verification/history", s.cookie()), 200).toString();
            assertThat(history.contains("Typed practice identity")).as(label).isEqualTo(t1);
            assertThat(history.contains("Typed practice ID")).as(label).isEqualTo(t2);
            assertThat(history.contains("Typed fictional address")).as(label).isEqualTo(t3);
            assertThat(history).doesNotContain(SENTINEL);
        }
        // No typed value reached any table in any schema.
        assertThat(rowsContaining(SENTINEL)).isZero();
        assertThat(rowsContaining("ZK-NIN-4826")).isZero();
        assertThat(rowsContaining("ZK-BILL-8041")).isZero();
    }

    @Test
    void typedFormatsAreCheckedOnTheServerAndNameOnlyTheField() throws Exception {
        var s = customer("t_formats", "Formats T");
        // An eleven-digit value looks like a real NIN and is refused without echoing it.
        var real = body(typed(s, "TIER_1", Map.of("alias", "Demo-Amara", "practiceCode", "12345678901"), UUID.randomUUID()), 422);
        assertThat(real.get("code").asString()).isEqualTo("REAL_ID_REFUSED");
        assertThat(real.get("field").asString()).isEqualTo("practiceCode");
        assertThat(real.toString()).doesNotContain("12345678901");
        for (var bad : new String[] {"ZK-BVN-4826", "zk-nin-4826", " ZK-NIN-4826", "ZK-NIN-4826 ", "ZK-NIN-48261", "ZK-NIN-48 6"}) {
            var refused = body(typed(s, "TIER_1", Map.of("alias", "Demo-Amara", "practiceCode", bad), UUID.randomUUID()), 422);
            assertThat(refused.get("code").asString()).as(bad).isEqualTo("PRACTICE_FORMAT");
            assertThat(refused.get("field").asString()).as(bad).isEqualTo("practiceCode");
        }
        assertThat(body(typed(s, "TIER_1", Map.of("alias", "Amara", "practiceCode", "ZK-NIN-4826"), UUID.randomUUID()), 422)
                .get("field").asString()).isEqualTo("alias");

        // Exactly one path, exactly the tier's fields, and no typed code through the sample path.
        String key = UUID.randomUUID().toString();
        assertThat(post("/api/v1/customer/verification-applications", s, "{\"requestId\":\"" + key
                + "\",\"targetTier\":\"TIER_1\",\"fixture\":\"DEMO-ID-01\",\"practice\":{\"alias\":\"Demo-Amara\","
                + "\"practiceCode\":\"ZK-NIN-4826\"}}", null).statusCode()).isEqualTo(400);
        assertThat(typed(s, "TIER_1", Map.of("alias", "Demo-Amara"), UUID.randomUUID()).statusCode()).isEqualTo(400);
        assertThat(typed(s, "TIER_1", Map.of("alias", "Demo-Amara", "practiceCode", "ZK-NIN-4826", "tier", "TIER_3"),
                UUID.randomUUID()).statusCode()).isEqualTo(400);
        assertThat(sample(s, "TIER_1", "DEMO-TYPEDID-01", null, UUID.randomUUID()).statusCode()).isEqualTo(422);
        // The wrong tier is refused whichever path asks.
        assertThat(typed(s, "TIER_2", tier2("ZK-ID-3159", "PORTRAIT_A"), UUID.randomUUID()).statusCode()).isEqualTo(422);
        assertThat(tier(s)).isEqualTo("UNVERIFIED");
        assertThat(rowsContaining("Demo-Amara")).isZero();
    }

    @Test
    void failedTypedAttemptsNeverRaiseLimitsAndRetriesAreSafe() throws Exception {
        var s = customer("t_retry", "Retry T");
        // Practice code 0000 simulates an expired document.
        var expiredKey = UUID.randomUUID();
        var expired = body(typed(s, "TIER_1", tier1("ZK-NIN-0000"), expiredKey), 200);
        assertThat(expired.get("outcome").asString()).isEqualTo("REJECTED");
        assertThat(expired.get("reason").asString()).isEqualTo("DOCUMENT_EXPIRED");
        assertThat(tier(s)).isEqualTo("UNVERIFIED");
        assertThat(perPayment(s)).isZero();
        // A duplicate submission returns the original decision. Another variant under the same key conflicts.
        assertThat(body(typed(s, "TIER_1", tier1("ZK-NIN-0000"), expiredKey), 200).get("reason").asString()).isEqualTo("DOCUMENT_EXPIRED");
        assertThat(body(typed(s, "TIER_1", tier1("ZK-NIN-4826"), expiredKey), 409).get("code").asString()).isEqualTo("KEY_CONFLICT");

        var approvedKey = UUID.randomUUID();
        assertThat(body(typed(s, "TIER_1", tier1("ZK-NIN-4826"), approvedKey), 200).get("outcome").asString()).isEqualTo("APPROVED");
        assertThat(body(typed(s, "TIER_1", tier1("ZK-NIN-4826"), approvedKey), 200).get("outcome").asString()).isEqualTo("APPROVED");
        assertThat(adminLong("SELECT count(*) FROM verify.event e JOIN identity.customer_profile p ON p.customer_id=e.customer_id "
                + "WHERE p.username='t_retry' AND e.kind='APPROVED'")).isEqualTo(1);

        // Portrait B is the retake case. The camera step then succeeds and still sends no image.
        var dark = body(typed(s, "TIER_2", tier2("ZK-ID-3159", "PORTRAIT_B"), UUID.randomUUID()), 200);
        assertThat(dark.get("reason").asString()).isEqualTo("POOR_QUALITY");
        assertThat(body(typed(s, "TIER_2", tier2("ZK-ID-0000", "CAMERA"), UUID.randomUUID()), 200).get("reason").asString())
                .isEqualTo("DOCUMENT_EXPIRED");
        assertThat(perPayment(s)).isEqualTo(2_500_000);
        assertThat(body(typed(s, "TIER_2", tier2("ZK-ID-3159", "CAMERA"), UUID.randomUUID()), 200).get("outcome").asString())
                .isEqualTo("APPROVED");

        // Five applications per Lagos day is the existing cap; a sixth is refused and changes nothing.
        assertThat(body(typed(s, "TIER_3", tier3("ZK-BILL-8041"), UUID.randomUUID()), 429).get("code").asString())
                .isEqualTo("RATE_LIMITED");
        assertThat(tier(s)).isEqualTo("TIER_2");

        // Tier 3 (a fresh customer): a stale practice bill is rejected by the reviewer and Tier 2 stays.
        var s3 = customer("t_retry3", "Retry Three");
        body(typed(s3, "TIER_1", tier1("ZK-NIN-4826"), UUID.randomUUID()), 200);
        body(typed(s3, "TIER_2", tier2("ZK-ID-3159", "PORTRAIT_A"), UUID.randomUUID()), 200);
        var staleKey = UUID.randomUUID();
        assertThat(body(typed(s3, "TIER_3", tier3("ZK-BILL-0000"), staleKey), 200).get("outcome").asString()).isEqualTo("IN_REVIEW");
        assertThat(body(typed(s3, "TIER_3", tier3("ZK-BILL-8041"), UUID.randomUUID()), 409).get("code").asString())
                .isEqualTo("APPLICATION_OPEN");
        assertThat(decided(() -> typed(s3, "TIER_3", tier3("ZK-BILL-0000"), staleKey)).get("reason").asString())
                .isEqualTo("STALE_DOCUMENT");
        assertThat(tier(s3)).isEqualTo("TIER_2");
        assertThat(perPayment(s3)).isEqualTo(10_000_000);
        var goodKey = UUID.randomUUID();
        typed(s3, "TIER_3", tier3("ZK-BILL-8041"), goodKey);
        assertThat(decided(() -> typed(s3, "TIER_3", tier3("ZK-BILL-8041"), goodKey)).get("outcome").asString()).isEqualTo("APPROVED");
        assertThat(tier(s3)).isEqualTo("TIER_3");
        assertThat(rowsContaining(SENTINEL)).isZero();
    }

    @Test
    void eachTierAllowsItsExactLimitAndRefusesOneKoboMore() throws Exception {
        var payer = customer("t_bound", "Bound T");
        var payee = customer("t_payee", "Payee T");
        String to = accountNumber(payee);
        long[] caps = {2_500_000, 10_000_000, 50_000_000};
        for (int t = 0; t < 3; t++) {
            if (t == 0) body(typed(payer, "TIER_1", tier1("ZK-NIN-4826"), UUID.randomUUID()), 200);
            if (t == 1) body(typed(payer, "TIER_2", tier2("ZK-ID-3159", "PORTRAIT_A"), UUID.randomUUID()), 200);
            if (t == 2) {
                var key = UUID.randomUUID();
                typed(payer, "TIER_3", tier3("ZK-BILL-8041"), key);
                decided(() -> typed(payer, "TIER_3", tier3("ZK-BILL-8041"), key));
            }
            assertThat(perPayment(payer)).isEqualTo(caps[t]);
            // One kobo above the cap is refused for the limit before funds are considered.
            var over = send(payer, to, caps[t] + 1, null);
            assertThat(over.statusCode()).as("tier " + (t + 1)).isEqualTo(422);
            assertThat(read(over).get("reason").asString()).as("tier " + (t + 1)).isEqualTo("LIMIT_SINGLE");
        }
        // The exact Tier 1 cap was proven in RegisteredTransfersHttpTests; at Tier 3 the cap itself is not a
        // limit refusal: the opening ₦100,000 is the binding reason.
        var exact = send(payer, to, caps[2], null);
        assertThat(read(exact).get("reason").asString()).isEqualTo("INSUFFICIENT_FUNDS");
        assertThat(adminLong("SELECT count(*) FROM payments.ledger_issue")).isZero();
    }

    @Test
    void theTypedCodeMappingIsPure() {
        assertThat(VerifyService.typedCodes("TIER_1", tier1("ZK-NIN-1234"))).containsExactly("DEMO-TYPEDID-01", null);
        assertThat(VerifyService.typedCodes("TIER_2", tier2("ZK-ID-1234", "PORTRAIT_B"))).containsExactly("DEMO-TYPEDSELFIE-03", null);
        assertThat(VerifyService.typedCodes("TIER_3", Map.of("unit", "7", "street", "Close", "proofType", "ELECTRICITY",
                "billCode", "ZK-BILL-1111"))).containsExactly("DEMO-TYPEDADDR-01", "DEMO-TYPEDBILL-01");
        assertThatThrownBy(() -> VerifyService.typedCodes("TIER_3", Map.of("unit", "0", "street", "Close",
                "proofType", "WATER", "billCode", "ZK-BILL-1111"))).isInstanceOf(TransactionSecurity.Refused.class);
        assertThat(VerifyService.decide("TIER_3", "DEMO-ADDR-01", "DEMO-TYPEDBILL-01").reason()).isEqualTo("ADDRESS_MISMATCH");
    }

    /** Rows in every table of every application schema whose text contains the value. */
    static long rowsContaining(String value) throws Exception {
        return adminLong("SELECT coalesce(sum((xpath('/row/c/text()', query_to_xml(format("
                + "'SELECT count(*) AS c FROM %I.%I t WHERE t::text LIKE %L', table_schema, table_name, '%" + value + "%'), "
                + "false, true, '')))[1]::text::bigint), 0) FROM information_schema.tables "
                + "WHERE table_type='BASE TABLE' AND table_schema NOT IN ('pg_catalog','information_schema')");
    }
}
