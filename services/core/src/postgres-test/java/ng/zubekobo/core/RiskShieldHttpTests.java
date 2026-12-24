package ng.zubekobo.core;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * M4 Shield on a disposable database with a stub intelligence service (no Python, no OpenRouter, no cost).
 * The stub checks the HMAC signature exactly like services/intelligence does. Covers holding a transfer
 * (rules and model), reserved funds, idempotent retries, cancellation, a reviewer-style release that posts
 * once, the fallback when the service is down, explanations, and monthly insights.
 */
class RiskShieldHttpTests extends CustomerHttpTest {
    private static final String C = "/api/v1/customer/";
    static final String KEY = "intelligence-test-key-" + "x".repeat(40);
    static volatile double score = 0.10;
    static volatile boolean up = true;
    static volatile boolean explainOk = true;
    static final AtomicInteger scored = new AtomicInteger(), explained = new AtomicInteger(), badSignatures = new AtomicInteger();
    static final HttpServer STUB = stub();

    static HttpServer stub() {
        try {
            var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/", exchange -> {
                byte[] body = exchange.getRequestBody().readAllBytes();
                String path = exchange.getRequestURI().getPath();
                String ts = exchange.getRequestHeaders().getFirst("X-ZK-Timestamp");
                String sig = exchange.getRequestHeaders().getFirst("X-ZK-Signature");
                String answer;
                int status = 200;
                try {
                    var mac = Mac.getInstance("HmacSHA256");
                    mac.init(new SecretKeySpec(KEY.getBytes(StandardCharsets.US_ASCII), "HmacSHA256"));
                    mac.update((ts + "\n" + path + "\n").getBytes(StandardCharsets.US_ASCII));
                    boolean valid = sig != null && sig.equals(HexFormat.of().formatHex(mac.doFinal(body)));
                    if (!valid) badSignatures.incrementAndGet();
                    if (!up || !valid) {
                        status = up ? 401 : 503;
                        answer = "{}";
                    } else if (path.equals("/v1/score")) {
                        scored.incrementAndGet();
                        answer = "{\"score\":" + score + ",\"threshold\":0.89,\"modelVersion\":\"stub-1\",\"reasons\":[\"new_recipient\"]}";
                    } else {
                        explained.incrementAndGet();
                        String text = new String(body, StandardCharsets.UTF_8).contains("\"insight\"")
                                ? "{\"source\":\"model\",\"text\":\"Stub summary of your month.\",\"evidenceIds\":[\"in\",\"out\"]}"
                                : "{\"source\":\"model\",\"text\":\"Stub explanation of the hold.\",\"evidenceIds\":[\"amount\"]}";
                        answer = explainOk ? text : "{\"source\":\"unavailable\",\"reason\":\"DAILY_CAP\"}";
                    }
                } catch (Exception e) {
                    status = 500;
                    answer = "{}";
                }
                byte[] out = answer.getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(status, out.length);
                exchange.getResponseBody().write(out);
                exchange.close();
            });
            server.start();
            return server;
        } catch (java.io.IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @DynamicPropertySource
    static void intelligence(DynamicPropertyRegistry props) {
        props.add("zubekobo.intelligence.enabled", () -> "true");
        props.add("zubekobo.intelligence.url", () -> "http://127.0.0.1:" + STUB.getAddress().getPort());
        props.add("zubekobo.intelligence.key", () -> KEY);
    }

    String payment(JsonNode receipt) { return receipt.get("id").asString(); }

    long count(String sql) throws Exception { return adminLong(sql); }

    JsonNode holds(Session s) throws Exception { return read(get(C + "holds", s.cookie())).get("items"); }

    /** M4: AI wording is written in the background; the first answer is the template, marked updating. */
    JsonNode settledHold(Session s) throws Exception {
        for (int i = 0; i < 40; i++) {
            var hold = holds(s).get(0);
            if (!hold.get("explanation").has("updating")) return hold;
            Thread.sleep(250);
        }
        throw new AssertionError("the AI wording was never written");
    }

    /** A pays B three ₦2,000 transfers, so A has history to compare with. */
    void history(Session a, String bNumber) throws Exception {
        for (int i = 0; i < 3; i++) assertThat(send(a, bNumber, 200_000, null).statusCode()).isEqualTo(201);
    }

    @Test
    void ratioRuleHoldsATransferReservesTheMoneyAndTheCustomerCanCancel() throws Exception {
        score = 0.10;
        up = true;
        explainOk = true;
        var ada = customer("r_ada", "Ada Risk");
        setTier("r_ada", "TIER_3");
        var bisi = customer("r_bisi", "Bisi Usual");
        var chidi = customer("r_chidi", "Chidi New");
        history(ada, accountNumber(bisi));
        var phone = signIn("r_ada", passwords.get("r_ada"), PHONE);  // a new device
        long before = available(phone);
        long payments = count("SELECT count(*) FROM payments.payment");
        String key = UUID.randomUUID().toString();

        String intent = reviewTransfer(phone, accountNumber(chidi), 3_000_000);
        var held = confirmTransfer(phone, intent, key);
        assertThat(held.statusCode()).as(held.body()).isEqualTo(202);
        var receipt = read(held);
        assertThat(receipt.get("state").asString()).isEqualTo("HELD");
        assertThat(receipt.get("reference").isNull()).isTrue();
        assertThat(count("SELECT count(*) FROM payments.payment")).as("nothing posted").isEqualTo(payments);
        assertThat(available(phone)).as("the money is reserved").isEqualTo(before - 3_000_000);
        assertThat(balance(chidi)).isEqualTo(10_000_000);
        assertThat(count("SELECT count(*) FROM security.shield WHERE decision='REVIEW' AND 'RATIO_NEW_RECIPIENT_NEW_DEVICE' = ANY(reasons)")).isOne();

        // A retry with the same key and review answers with the same hold; another review with that key is 409.
        var replay = confirmTransfer(phone, intent, key);
        assertThat(replay.statusCode()).isEqualTo(200);
        assertThat(send(phone, accountNumber(chidi), 3_000_000, key).statusCode()).isEqualTo(409);
        assertThat(payment(read(replay))).isEqualTo(payment(receipt));
        assertThat(read(replay).get("state").asString()).isEqualTo("HELD");
        assertThat(count("SELECT count(*) FROM payments.transfer_hold WHERE request_key='" + key + "'")).isOne();

        // The held money cannot be spent elsewhere: a savings deposit of the full original balance is refused.
        var goal = post(C + "savings", phone, "{\"name\":\"Rent\",\"targetKobo\":100000000}", null);
        assertThat(goal.statusCode()).as(goal.body()).isEqualTo(201);
        var deposit = post(C + "savings/" + read(goal).get("id").asString() + "/deposits", phone,
                "{\"amountKobo\":" + before + "}", UUID.randomUUID().toString());
        assertThat(deposit.statusCode()).isEqualTo(422);

        var first = holds(phone).get(0);
        assertThat(first.get("explanation").get("source").asString()).as("answered at once with the template").isEqualTo("TEMPLATE");
        assertThat(first.get("explanation").get("updating").asBoolean()).isTrue();
        var mine = settledHold(phone);
        assertThat(mine.get("state").asString()).isEqualTo("HELD");
        assertThat(mine.get("counterparty").asString()).isEqualTo("Chidi New");
        assertThat(mine.get("explanation").get("source").asString()).isEqualTo("MODEL");
        assertThat(mine.get("reasons").toString()).contains("much larger than usual");
        assertThat(read(get(C + "inbox", phone.cookie())).toString()).contains("HELD_FOR_REVIEW");

        var cancelled = post(C + "holds/" + payment(receipt) + "/cancel", phone, null, null);
        assertThat(cancelled.statusCode()).as(cancelled.body()).isEqualTo(200);
        assertThat(post(C + "holds/" + payment(receipt) + "/cancel", phone, null, null).statusCode()).isEqualTo(409);
        assertThat(available(phone)).as("money available again").isEqualTo(before);
        assertThat(holds(phone).get(0).get("state").asString()).isEqualTo("CANCELLED");
        assertThat(count("SELECT count(*) FROM payments.payment")).isEqualTo(payments);
        assertThat(count("SELECT count(*) FROM payments.ledger_issue")).isZero();
        assertThat(badSignatures.get()).isZero();
        // Another customer cannot see or cancel it.
        assertThat(holds(bisi).size()).isZero();
        assertThat(post(C + "holds/" + payment(receipt) + "/cancel", bisi, null, null).statusCode()).isEqualTo(404);
    }

    @Test
    void theModelHoldsAnUnusualPaymentAndAReleasePostsItExactlyOnce() throws Exception {
        up = true;
        explainOk = true;
        var tolu = customer("m_tolu", "Tolu Model");
        setTier("m_tolu", "TIER_3");
        var bisi = customer("m_bisi", "Bisi Usual");
        var dayo = customer("m_dayo", "Dayo New");
        score = 0.10;
        history(tolu, accountNumber(bisi));
        score = 0.95;  // the stub model now finds the next payment unusual; no rule fires for ₦3,000
        var held = send(tolu, accountNumber(dayo), 300_000, null);
        assertThat(held.statusCode()).as(held.body()).isEqualTo(202);
        String id = payment(read(held));
        assertThat(count("SELECT count(*) FROM security.review_case WHERE payment_id='" + id
                + "' AND 'MODEL_SCORE' = ANY(rules) AND score > 0.9 AND model_version='stub-1'")).isOne();
        long toluBefore = balance(tolu);

        // What a reviewer's release does in the database: post once, with the original claim.
        admin("SELECT payments.settle_hold('" + id + "', true, 'APPROVED', gen_random_uuid())");
        admin("SELECT payments.settle_hold('" + id + "', true, 'APPROVED', gen_random_uuid())");  // already decided
        assertThat(count("SELECT count(*) FROM payments.payment WHERE id='" + id + "' AND state='POSTED'")).isOne();
        assertThat(count("SELECT count(*) FROM payments.entry WHERE payment_id='" + id + "'")).isEqualTo(2);
        assertThat(balance(tolu)).isEqualTo(toluBefore - 300_000);
        assertThat(balance(dayo)).isEqualTo(10_300_000);
        assertThat(read(get(C + "inbox", dayo.cookie())).toString()).contains("TRANSFER_RECEIVED");
        assertThat(read(get(C + "payments/" + id, tolu.cookie())).get("state").asString()).isEqualTo("POSTED");
        assertThat(count("SELECT count(*) FROM payments.ledger_issue")).isZero();
        // A decided hold never changes again, even for the database owner.
        try {
            admin("UPDATE payments.transfer_hold SET state='HELD', outcome=NULL, decided_at=NULL WHERE payment_id='" + id + "'");
            throw new AssertionError("a decided hold was changed");
        } catch (java.sql.SQLException expected) {
            assertThat(expected.getMessage()).contains("changes once");
        }
    }

    @Test
    void whenTheServiceIsDownRulesStillApplyAndTemplatesExplain() throws Exception {
        var kemi = customer("d_kemi", "Kemi Down");
        setTier("d_kemi", "TIER_3");
        var bisi = customer("d_bisi", "Bisi Usual");
        var femi = customer("d_femi", "Femi New");
        score = 0.95;
        up = true;
        history(kemi, accountNumber(bisi));
        up = false;  // the model is unreachable: the high stub score must not matter
        var allowed = send(kemi, accountNumber(femi), 300_000, null);
        assertThat(allowed.statusCode()).as("no rule fires and there is no model: allowed").isEqualTo(201);
        assertThat(count("SELECT count(*) FROM security.shield s JOIN identity.customer_profile p ON p.customer_id=s.customer_id "
                + "WHERE p.username='d_kemi' AND s.decision='ALLOW' AND s.score IS NULL")).isOne();
        var phone = signIn("d_kemi", passwords.get("d_kemi"), PHONE);
        var lagos = customer("d_lagos", "Lagos New");
        var held = send(phone, accountNumber(lagos), 2_500_000, null);
        assertThat(held.statusCode()).as("the ratio rule works without the model").isEqualTo(202);
        var explanation = holds(phone).get(0).get("explanation");
        assertThat(explanation.get("source").asString()).isEqualTo("TEMPLATE");
        assertThat(explanation.get("text").asString()).contains("₦25,000.00").contains("new device")
                .contains("cancel");
        up = true;
    }

    @Test
    void insightsSumTheMonthAndCacheTheSummary() throws Exception {
        up = true;
        explainOk = true;
        score = 0.10;
        var ngozi = customer("i_ngozi", "Ngozi Insight");
        setTier("i_ngozi", "TIER_1");
        var bisi = customer("i_bisi", "Bisi Insight");
        assertThat(send(ngozi, accountNumber(bisi), 500_000, null).statusCode()).isEqualTo(201);
        var month = read(get(C + "insights", ngozi.cookie()));
        assertThat(month.get("moneyInKobo").asLong()).isEqualTo(10_000_000);
        assertThat(month.get("moneyOutKobo").asLong()).isEqualTo(500_000);
        assertThat(month.get("out").get(0).get("key").asString()).isEqualTo("transfers");
        assertThat(month.get("summary").get("source").asString()).as("answered at once").isEqualTo("TEMPLATE");
        assertThat(month.get("summary").get("updating").asBoolean()).isTrue();
        for (int i = 0; i < 40 && !read(get(C + "insights", ngozi.cookie())).get("summary").get("source").asString().equals("MODEL"); i++) {
            Thread.sleep(250);
        }
        assertThat(read(get(C + "insights", ngozi.cookie())).get("summary").get("source").asString()).isEqualTo("MODEL");
        int calls = explained.get();
        assertThat(read(get(C + "insights", ngozi.cookie())).get("summary").get("text").asString())
                .isEqualTo("Stub summary of your month.");
        assertThat(explained.get()).as("cached for the day").isEqualTo(calls);
        explainOk = false;
        var other = read(get(C + "insights", bisi.cookie())).get("summary");
        assertThat(other.get("source").asString()).isEqualTo("TEMPLATE");
        assertThat(other.get("text").asString()).contains("₦105,000.00").contains("₦0.00");
        explainOk = true;
        String last = java.time.YearMonth.now(CustomerRecords.LAGOS).minusMonths(1).toString();
        var earlier = get(C + "insights?month=" + last, ngozi.cookie());
        assertThat(earlier.statusCode()).as(earlier.body()).isEqualTo(200);
        assertThat(read(earlier).get("month").asString()).isEqualTo(last);
        assertThat(read(earlier).get("moneyOutKobo").asLong()).as("nothing went out last month").isZero();
        String tooOld = java.time.YearMonth.now(CustomerRecords.LAGOS).minusMonths(13).toString();
        for (String bad : new String[]{"?month=2099-01", "?month=13", "?month=2026-1", "?other=1", "?month=" + tooOld}) {
            assertThat(get(C + "insights" + bad, ngozi.cookie()).statusCode()).as(bad).isEqualTo(400);
        }
        assertThat(get(C + "insights", null).statusCode()).isEqualTo(401);
    }
}
