package ng.zubekobo.core;

import java.net.http.HttpResponse;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.time.Instant;
import java.time.ZoneId;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** Phase B: Verify Tier 1 and registered transfers within limits. T16, T25 and parts of T26. */
class RegisteredTransfersHttpTests extends CustomerHttpTest {

    // ---- helpers ---------------------------------------------------------------------------

    HttpResponse<String> apply(Session s, String target, String fixture, UUID key) throws Exception {
        return post("/api/v1/customer/verification-applications", s, json.writeValueAsString(json.createObjectNode()
                .put("requestId", key.toString()).put("targetTier", target).put("fixture", fixture)), null);
    }

    void tier1(Session s) throws Exception {
        var approved = apply(s, "TIER_1", "DEMO-ID-01", UUID.randomUUID());
        assertThat(approved.statusCode()).isEqualTo(200);
        assertThat(read(approved).get("outcome").asString()).isEqualTo("APPROVED");
    }

    HttpResponse<String> review(Session s, String reference, long kobo) throws Exception {
        return post("/api/v1/customer/transfer-intents", s, json.writeValueAsString(json.createObjectNode()
                .put("recipientReference", reference).put("amountKobo", kobo)), null);
    }

    String intent(Session s, String reference, long kobo) throws Exception {
        var response = review(s, reference, kobo);
        assertThat(response.statusCode()).as(response.body()).isEqualTo(201);
        return read(response).get("intentId").asString();
    }

    HttpResponse<String> confirm(Session s, String intent, UUID key) throws Exception {
        return post("/api/v1/customer/transfer-intents/" + intent + "/confirm", s, null, key.toString());
    }

    /** Review and confirm. Returns the confirmation response. */
    HttpResponse<String> pay(Session s, String reference, long kobo) throws Exception {
        return confirm(s, intent(s, reference, kobo), UUID.randomUUID());
    }

    JsonNode limits(Session s) throws Exception {
        var response = get("/api/v1/customer/limits", s.cookie());
        assertThat(response.statusCode()).isEqualTo(200);
        return read(response);
    }

    static String state(HttpResponse<String> r, CustomerHttpTest t) { return t.read(r).get("state").asString(); }

    // ---- tests -----------------------------------------------------------------------------

    @Test
    void newCustomersStartUnverifiedAndOnlyTheServerApprovesTier1() throws Exception {
        var ada = customer("b_ada", "Ada B");
        var ben = customer("b_ben", "Ben B");
        var start = limits(ada);
        assertThat(start.get("tier").asString()).isEqualTo("UNVERIFIED");
        assertThat(start.get("remainingKobo").asLong()).isZero();
        var verification = read(get("/api/v1/customer/verification", ada.cookie()));
        assertThat(verification.get("nextTier").asString()).isEqualTo("TIER_1");
        assertThat(verification.get("fixtures").size()).isEqualTo(3);

        // Unverified: review works, confirmation is declined and stored, nothing moves.
        var declined = pay(ada, reference(ben), 100_000);
        assertThat(declined.statusCode()).isEqualTo(422);
        assertThat(read(declined).get("reason").asString()).isEqualTo("LIMIT_UNVERIFIED");
        assertThat(balance(ada)).isEqualTo(10_000_000);

        var mismatch = UUID.randomUUID();
        var rejected = apply(ada, "TIER_1", "DEMO-ID-02", mismatch);
        assertThat(rejected.statusCode()).isEqualTo(200);
        assertThat(read(rejected).get("outcome").asString()).isEqualTo("REJECTED");
        assertThat(read(rejected).get("reason").asString()).isEqualTo("NAME_MISMATCH");
        assertThat(read(rejected).get("tier").asString()).isEqualTo("UNVERIFIED");

        var key = UUID.randomUUID();
        assertThat(read(apply(ada, "TIER_1", "DEMO-ID-01", key)).get("outcome").asString()).isEqualTo("APPROVED");
        // Replays return their original outcomes. Nothing is approved twice.
        assertThat(read(apply(ada, "TIER_1", "DEMO-ID-01", key)).get("outcome").asString()).isEqualTo("APPROVED");
        assertThat(read(apply(ada, "TIER_1", "DEMO-ID-02", mismatch)).get("outcome").asString()).isEqualTo("REJECTED");
        assertThat(apply(ada, "TIER_1", "DEMO-ID-03", key).statusCode()).isEqualTo(409);
        assertThat(limits(ada).get("tier").asString()).isEqualTo("TIER_1");
        String adaId = "(SELECT customer_id FROM identity.customer_profile WHERE username='b_ada')";
        assertThat(adminLong("SELECT count(*) FROM verify.event WHERE kind='APPROVED' AND customer_id=" + adaId)).isOne();
        assertThat(adminLong("SELECT count(*) FROM finance.opening_grant g JOIN finance.wallet_owner o "
                + "ON (o.ledger_id,o.id)=(g.ledger_id,g.owner_id) WHERE o.customer_id=" + adaId)).isOne();

        // Only the next tier, only allowlisted fixtures, and no client-chosen tier field.
        assertThat(apply(ada, "TIER_1", "DEMO-ID-01", UUID.randomUUID()).statusCode()).isEqualTo(422);
        assertThat(apply(ada, "TIER_3", "DEMO-ID-01", UUID.randomUUID()).statusCode()).isEqualTo(422);
        assertThat(post("/api/v1/customer/verification-applications", ada, "{\"requestId\":\"" + UUID.randomUUID()
                + "\",\"targetTier\":\"TIER_2\",\"fixture\":\"DEMO-ID-01\",\"tier\":\"TIER_3\"}", null).statusCode())
                .isEqualTo(400);
        assertThat(limits(ada).get("tier").asString()).isEqualTo("TIER_1");
    }

    @Test
    void twoCustomersPayEachOtherAndSeeOnlyTheirOwnSide() throws Exception {
        var ngozi = customer("b_ngozi", "Ngozi B");
        var tunde = customer("b_tunde", "Tunde B");
        var chidi = customer("b_chidi", "Chidi B");
        tier1(ngozi);
        tier1(tunde);

        var review = review(ngozi, reference(tunde), 2_000_000);
        assertThat(review.statusCode()).isEqualTo(201);
        var details = read(review);
        assertThat(details.get("recipientName").asString()).isEqualTo("Tunde B");
        assertThat(details.get("recipientReference").asString()).matches("ZK-…[0-9A-F]{4}");
        assertThat(details.get("feeKobo").asLong()).isZero();
        String intent = details.get("intentId").asString();
        var key = UUID.randomUUID();
        var posted = confirm(ngozi, intent, key);
        assertThat(posted.statusCode()).isEqualTo(201);
        var receipt = read(posted);
        assertThat(receipt.get("state").asString()).isEqualTo("POSTED");
        assertThat(receipt.get("direction").asString()).isEqualTo("OUT");
        assertThat(receipt.get("reference").asString()).matches("ZKT-[0-9A-F]{32}");
        String payment = receipt.get("id").asString();
        assertThat(balance(ngozi)).isEqualTo(8_000_000);
        assertThat(balance(tunde)).isEqualTo(12_000_000);

        // Replay returns the same payment. The same key with another review, or the same review with another key, conflicts.
        var replay = confirm(ngozi, intent, key);
        assertThat(replay.statusCode()).isEqualTo(200);
        assertThat(read(replay).get("id").asString()).isEqualTo(payment);
        assertThat(confirm(ngozi, intent(ngozi, reference(tunde), 100), key).statusCode()).isEqualTo(409);
        assertThat(confirm(ngozi, intent, UUID.randomUUID()).statusCode()).isEqualTo(409);
        assertThat(balance(ngozi)).isEqualTo(8_000_000);

        // Recipient sees an incoming line with the sender's name. A third customer sees nothing.
        var incoming = read(get("/api/v1/customer/payments/" + payment, tunde.cookie()));
        assertThat(incoming.get("direction").asString()).isEqualTo("IN");
        assertThat(incoming.get("counterparty").asString()).isEqualTo("Ngozi B");
        assertThat(get("/api/v1/customer/payments/" + payment, chidi.cookie()).statusCode()).isEqualTo(404);
        assertThat(confirm(chidi, intent, UUID.randomUUID()).statusCode()).isEqualTo(404);
        var tundeHistory = read(get("/api/v1/customer/payments?limit=10", tunde.cookie())).get("items");
        assertThat(tundeHistory.size()).isOne();
        var ngoziHistory = read(get("/api/v1/customer/payments", ngozi.cookie())).get("items");
        assertThat(ngoziHistory.get(0).get("direction").asString()).isEqualTo("OUT");
        assertThat(get("/api/v1/customer/payments?limit=99", ngozi.cookie()).statusCode()).isEqualTo(400);

        // Self, unknown and expired.
        assertThat(review(ngozi, reference(ngozi), 100).statusCode()).isEqualTo(422);
        assertThat(review(ngozi, "ZK-" + "0".repeat(32), 100).statusCode()).isEqualTo(404);
        assertThat(review(ngozi, reference(tunde), 0).statusCode()).isEqualTo(422);
        String stale = intent(ngozi, reference(tunde), 100);
        admin("UPDATE payments.intent SET expires_at=created_at+interval '1 microsecond' WHERE id='" + stale + "'");
        var expired = confirm(ngozi, stale, UUID.randomUUID());
        assertThat(expired.statusCode()).isEqualTo(422);
        assertThat(read(expired).get("code").asString()).isEqualTo("INTENT_EXPIRED");
        assertThat(balance(ngozi)).isEqualTo(8_000_000);
        assertThat(adminLong("SELECT count(*) FROM payments.ledger_issue")).isZero();
    }

    @Test
    void tier1LimitsFollowTheLagosDay() throws Exception {
        var femi = customer("b_femi", "Femi B");
        var sade = customer("b_sade", "Sade B");
        tier1(femi);
        String to = reference(sade);

        var over = pay(femi, to, 2_500_001);
        assertThat(over.statusCode()).isEqualTo(422);
        assertThat(read(over).get("reason").asString()).isEqualTo("LIMIT_SINGLE");
        String first = intent(femi, to, 2_500_000);
        var firstKey = UUID.randomUUID();
        assertThat(confirm(femi, first, firstKey).statusCode()).isEqualTo(201);
        assertThat(pay(femi, to, 2_000_000).statusCode()).isEqualTo(201);
        var daily = pay(femi, to, 500_001);
        assertThat(read(daily).get("reason").asString()).isEqualTo("LIMIT_DAILY");
        var view = limits(femi);
        assertThat(view.get("postedTodayKobo").asLong()).isEqualTo(4_500_000);
        assertThat(view.get("remainingKobo").asLong()).isEqualTo(500_000);
        assertThat(view.get("perPaymentKobo").asLong()).isEqualTo(2_500_000);
        assertThat(view.get("dailyKobo").asLong()).isEqualTo(5_000_000);
        var resets = Instant.parse(view.get("resetsAt").asString()).atZone(ZoneId.of("Africa/Lagos"));
        assertThat(resets.getHour()).isZero();
        assertThat(resets.getMinute()).isZero();
        assertThat(pay(femi, to, 500_000).statusCode()).isEqualTo(201);
        assertThat(read(pay(femi, to, 1)).get("reason").asString()).isEqualTo("LIMIT_DAILY");

        // A replay never uses allowance again.
        assertThat(confirm(femi, first, firstKey).statusCode()).isEqualTo(200);
        assertThat(limits(femi).get("postedTodayKobo").asLong()).isEqualTo(5_000_000);

        // One microsecond before Lagos midnight belongs to yesterday. Midnight itself is today.
        String femiAccount = "(SELECT w.account_id FROM finance.wallet w JOIN finance.wallet_owner o "
                + "ON (o.ledger_id,o.id)=(w.ledger_id,w.owner_id) JOIN identity.customer_profile p "
                + "ON p.customer_id=o.customer_id WHERE p.username='b_femi')";
        admin("UPDATE payments.payment SET decided_at=payments.lagos_day_start(clock_timestamp())"
                + "-interval '1 microsecond' WHERE source_account=" + femiAccount);
        assertThat(limits(femi).get("remainingKobo").asLong()).isEqualTo(5_000_000);
        admin("UPDATE payments.payment SET decided_at=payments.lagos_day_start(clock_timestamp()) "
                + "WHERE source_account=" + femiAccount);
        assertThat(limits(femi).get("remainingKobo").asLong()).isZero();
        assertThat(balance(femi)).isEqualTo(5_000_000);
        assertThat(balance(sade)).isEqualTo(15_000_000);
    }

    @Test
    void twoDevicesCannotOverspendTheLastAllowance() throws Exception {
        var kemi = customer("b_kemi", "Kemi B");
        var obi = customer("b_obi", "Obi B");
        tier1(kemi);
        var phone = signIn("b_kemi", passwords.get("b_kemi"));
        String to = reference(obi);
        String account = "(SELECT w.account_id FROM finance.wallet w JOIN finance.wallet_owner o "
                + "ON (o.ledger_id,o.id)=(w.ledger_id,w.owner_id) JOIN identity.customer_profile p "
                + "ON p.customer_id=o.customer_id WHERE p.username='b_kemi')";
        try (var pool = Executors.newFixedThreadPool(2)) {
            // Two rounds of ₦48,000 fit within Kemi's ₦100,000 opening balance.
            for (int round = 0; round < 2; round++) {
                // Start each round with ₦40,000 already sent today, so ₦10,000 remains.
                admin("UPDATE payments.payment SET decided_at=decided_at-interval '2 days' WHERE source_account=" + account);
                assertThat(pay(kemi, to, 2_500_000).statusCode()).isEqualTo(201);
                assertThat(pay(kemi, to, 1_500_000).statusCode()).isEqualTo(201);
                String a = intent(kemi, to, 800_000);
                String b = intent(phone, to, 800_000);
                var gate = new CyclicBarrier(2);
                var left = pool.submit(() -> { gate.await(10, TimeUnit.SECONDS); return confirm(kemi, a, UUID.randomUUID()); });
                var right = pool.submit(() -> { gate.await(10, TimeUnit.SECONDS); return confirm(phone, b, UUID.randomUUID()); });
                var x = left.get(30, TimeUnit.SECONDS);
                var y = right.get(30, TimeUnit.SECONDS);
                assertThat(x.statusCode() + y.statusCode()).as(x.body() + y.body()).isEqualTo(201 + 422);
                var loser = x.statusCode() == 422 ? x : y;
                assertThat(read(loser).get("reason").asString()).isEqualTo("LIMIT_DAILY");
                assertThat(limits(kemi).get("postedTodayKobo").asLong()).isEqualTo(4_800_000);
            }
        }
        assertThat(balance(kemi) + balance(obi)).isEqualTo(20_000_000);
        assertThat(adminLong("SELECT count(*) FROM payments.ledger_issue")).isZero();
    }

    @Test
    void concurrentPaymentsCannotOverdraw() throws Exception {
        var uche = customer("b_uche", "Uche B");
        var bola = customer("b_bola", "Bola B");
        tier1(uche);
        // Fixture shortcut for a high tier. The customer API itself can only reach Tier 1 in phase B.
        admin("UPDATE verify.customer_tier SET tier='TIER_3' WHERE customer_id=(SELECT customer_id FROM "
                + "identity.customer_profile WHERE username='b_uche')");
        var phone = signIn("b_uche", passwords.get("b_uche"));
        String to = reference(bola);
        // M4: one small earlier payment, so Shield's large-first-payment rule does not hold the race below.
        assertThat(confirm(uche, intent(uche, to, 100_000), UUID.randomUUID()).statusCode()).isEqualTo(201);
        String a = intent(uche, to, 6_000_000);
        String b = intent(phone, to, 6_000_000);
        var gate = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var left = pool.submit(() -> { gate.await(10, TimeUnit.SECONDS); return confirm(uche, a, UUID.randomUUID()); });
            var right = pool.submit(() -> { gate.await(10, TimeUnit.SECONDS); return confirm(phone, b, UUID.randomUUID()); });
            var x = left.get(30, TimeUnit.SECONDS);
            var y = right.get(30, TimeUnit.SECONDS);
            assertThat(x.statusCode() + y.statusCode()).isEqualTo(201 + 422);
            assertThat(read(x.statusCode() == 422 ? x : y).get("reason").asString()).isEqualTo("INSUFFICIENT_FUNDS");
        }
        assertThat(balance(uche)).isEqualTo(3_900_000);
        assertThat(balance(bola)).isEqualTo(16_100_000);
        assertThat(adminLong("SELECT count(*) FROM payments.ledger_issue")).isZero();
    }

    @Test
    void databaseRolesRefuseForgedPostingsAndApprovals() throws Exception {
        customer("b_eze", "Eze B");
        try (var c = DriverManager.getConnection(db.getJdbcUrl(), db.getUsername(), db.getPassword());
             var sql = c.createStatement()) {
            // The customer role (even the approval-checking one) cannot approve, change a tier or read raw tables.
            sql.execute("SET ROLE zk_customer_approved");
            for (String forbidden : new String[]{
                    "SELECT * FROM verify.record_decision(gen_random_uuid(), gen_random_uuid(), true, NULL)",
                    "UPDATE verify.customer_tier SET tier='TIER_3'",
                    "SELECT * FROM payments.payment", "UPDATE payments.payment SET amount_kobo=1",
                    "DELETE FROM payments.entry"}) {
                assertThat(assertThrows(SQLException.class, () -> sql.execute(forbidden)).getSQLState())
                        .as(forbidden).isEqualTo("42501");
            }
            sql.execute("RESET ROLE");
            // A posting that does not match a claimed review is refused at commit, whoever inserts it.
            c.setAutoCommit(false);
            sql.execute("SET ROLE zk_payments_writer");
            UUID forged = UUID.randomUUID();
            String account = "(SELECT id FROM finance.account WHERE kind='CUSTOMER' LIMIT 1)";
            assertThrows(SQLException.class, () -> {
                sql.execute("INSERT INTO payments.payment(id,customer_id,request_key,intent_id,ledger_id,"
                        + "source_account,target_account,amount_kobo,currency,state,reason,tier,policy_version) "
                        + "VALUES ('" + forged + "',gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),"
                        + "(SELECT id FROM finance.ledger)," + account + "," + account + ",1,'NGN','POSTED',NULL,'TIER_3',1)");
                c.commit();
            });
            c.rollback();
        }
        assertThat(adminLong("SELECT count(*) FROM payments.payment WHERE amount_kobo=1 AND tier='TIER_3'")).isZero();
    }
}
