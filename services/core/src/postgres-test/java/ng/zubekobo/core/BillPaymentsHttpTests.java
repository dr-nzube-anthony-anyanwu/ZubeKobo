package ng.zubekobo.core;

import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.security.SecureRandom;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.Base64;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** Phase D: bills reserve, settle once, release once and keep holds through uncertainty. T05, T21, M3.9. */
@Import(BillPaymentsHttpTests.Stub.class)
@TestPropertySource(properties = {"zubekobo.bills.enabled=true", "zubekobo.bills.poll-ms=200"})
class BillPaymentsHttpTests extends CustomerHttpTest {
    @TestConfiguration
    static class Stub {
        @Bean StubPay stubPay() { return new StubPay(); }
    }

    @Autowired StubPay pay;

    @DynamicPropertySource
    static void payKey(DynamicPropertyRegistry props) throws Exception {
        var file = Files.createTempFile("zk-pay", ".key");
        Files.writeString(file, Base64.getEncoder().encodeToString(new SecureRandom().generateSeed(32)));
        file.toFile().deleteOnExit();
        props.add("zubekobo.pay.key-file", file::toString);
    }

    // ---- helpers ---------------------------------------------------------------------------

    Session tier(String username, String target) throws Exception {
        var s = customer(username, username.toUpperCase());
        post("/api/v1/customer/verification-applications", s, "{\"requestId\":\"" + UUID.randomUUID()
                + "\",\"targetTier\":\"TIER_1\",\"fixture\":\"DEMO-ID-01\"}", null);
        if (!"TIER_1".equals(target)) {
            admin("UPDATE verify.customer_tier SET tier='" + target + "' WHERE customer_id=(SELECT customer_id FROM "
                    + "identity.customer_profile WHERE username='" + username + "')");
        }
        return s;
    }

    String review(Session s, String meter, long kobo) throws Exception {
        var r = post("/api/v1/customer/bill-intents", s, "{\"meterNumber\":\"" + meter + "\",\"amountKobo\":" + kobo + "}", null);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        return read(r).get("intentId").asString();
    }

    HttpResponse<String> confirm(Session s, String intent, UUID key) throws Exception {
        return post("/api/v1/customer/bill-intents/" + intent + "/confirm", s, null, key.toString());
    }

    JsonNode bill(Session s, String id) throws Exception {
        var r = get("/api/v1/customer/bills/" + id, s.cookie());
        assertThat(r.statusCode()).isEqualTo(200);
        return read(r);
    }

    JsonNode until(Session s, String id, String state) throws Exception {
        for (int i = 0; i < 100; i++) {
            var b = bill(s, id);
            if (state.equals(b.get("state").asString())) return b;
            Thread.sleep(100);
        }
        throw new AssertionError("Bill did not reach " + state + ": " + bill(s, id));
    }

    JsonNode limits(Session s) throws Exception { return read(get("/api/v1/customer/limits", s.cookie())); }

    static long entries(String bill) throws Exception {
        return adminLong("SELECT count(*) FROM payments.bill_entry WHERE bill_id='" + bill + "'");
    }

    // ---- tests -----------------------------------------------------------------------------

    @Test
    void immediateSuccessPostsOnceWithAnUnusableToken() throws Exception {
        var ada = tier("d_ada", "TIER_1");
        var catalogue = read(get("/api/v1/customer/billers", ada.cookie()));
        assertThat(catalogue.get("meters").size()).isEqualTo(4);

        String intent = review(ada, "ZKM-1000-0001", 500_000);
        var key = UUID.randomUUID();
        var posted = confirm(ada, intent, key);
        assertThat(posted.statusCode()).as(posted.body()).isEqualTo(201);
        var receipt = read(posted);
        assertThat(receipt.get("state").asString()).isEqualTo("POSTED");
        assertThat(receipt.get("token").asString()).matches("SIM-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-NOT-VALID");
        assertThat(receipt.get("holder").asString()).isEqualTo("Sample Household A");
        String id = receipt.get("id").asString();
        assertThat(balance(ada)).isEqualTo(9_500_000);
        assertThat(limits(ada).get("postedTodayKobo").asLong()).isEqualTo(500_000);
        assertThat(limits(ada).get("activeHoldsKobo").asLong()).isZero();

        // A replay returns the same bill and token. Money moves once.
        var replay = confirm(ada, intent, key);
        assertThat(replay.statusCode()).isEqualTo(200);
        assertThat(read(replay).get("token").asString()).isEqualTo(receipt.get("token").asString());
        assertThat(entries(id)).isEqualTo(2);
        assertThat(pay.puts.get()).isGreaterThanOrEqualTo(1);
        assertThat(balance(ada)).isEqualTo(9_500_000);
        assertThat(adminLong("SELECT count(*) FROM payments.ledger_issue")).isZero();
    }

    @Test
    void definitiveFailureReleasesTheHoldOnce() throws Exception {
        var ben = tier("d_ben", "TIER_1");
        var failed = confirm(ben, review(ben, "ZKM-1000-0003", 700_000), UUID.randomUUID());
        assertThat(failed.statusCode()).isEqualTo(200);
        var receipt = read(failed);
        assertThat(receipt.get("state").asString()).isEqualTo("FAILED");
        assertThat(receipt.get("token").isNull()).isTrue();
        assertThat(balance(ben)).isEqualTo(10_000_000);
        var view = limits(ben);
        assertThat(view.get("activeHoldsKobo").asLong()).isZero();
        assertThat(view.get("postedTodayKobo").asLong()).isZero();
        assertThat(entries(receipt.get("id").asString())).isZero();
    }

    @Test
    void delayedSuccessHoldsFundsAndLimitsUntilItSettles() throws Exception {
        var chi = tier("d_chi", "TIER_1");
        var pending = confirm(chi, review(chi, "ZKM-1000-0002", 800_000), UUID.randomUUID());
        assertThat(pending.statusCode()).isEqualTo(202);
        String id = read(pending).get("id").asString();
        assertThat(read(pending).get("state").asString()).isEqualTo("PENDING");

        // The hold is not spending, but it counts against the daily limit and available funds.
        var view = limits(chi);
        assertThat(view.get("activeHoldsKobo").asLong()).isEqualTo(800_000);
        assertThat(view.get("remainingKobo").asLong()).isEqualTo(4_200_000);
        assertThat(balance(chi)).isEqualTo(10_000_000);
        assertThat(me(chi).get("wallet").get("availableKobo").asLong()).isEqualTo(9_200_000);

        // Logging out and in again leaves the hold in place. The worker keeps polling the same reference.
        var again = signIn("d_chi", passwords.get("d_chi"));
        assertThat(limits(again).get("activeHoldsKobo").asLong()).isEqualTo(800_000);
        Thread.sleep(2500);
        assertThat(bill(again, id).get("state").asString()).isEqualTo("PENDING");

        pay.decideAll();
        var settled = until(again, id, "POSTED");
        assertThat(settled.get("token").isNull()).isFalse();
        assertThat(balance(again)).isEqualTo(9_200_000);
        assertThat(limits(again).get("activeHoldsKobo").asLong()).isZero();
        assertThat(limits(again).get("postedTodayKobo").asLong()).isEqualTo(800_000);
        assertThat(entries(id)).isEqualTo(2);
        assertThat(pay.puts.get()).isPositive();
    }

    @Test
    void lostReplyKeepsTheHoldAndRecoversByLookupWithoutASecondSubmission() throws Exception {
        var dayo = tier("d_dayo", "TIER_1");
        String intent = review(dayo, "ZKM-1000-0001", 300_000);
        int putsBefore = pay.puts.get();
        pay.loseAllReplies = true;
        var unknown = confirm(dayo, intent, UUID.randomUUID());
        assertThat(unknown.statusCode()).isEqualTo(202);
        String id = read(unknown).get("id").asString();
        Thread.sleep(1500);
        assertThat(bill(dayo, id).get("state").asString()).isEqualTo("PENDING");
        assertThat(limits(dayo).get("activeHoldsKobo").asLong()).isEqualTo(300_000);
        pay.loseAllReplies = false;

        until(dayo, id, "POSTED");
        assertThat(pay.puts.get() - putsBefore).as("one submission only").isOne();
        assertThat(pay.gets.get()).isPositive();
        assertThat(entries(id)).isEqualTo(2);
        assertThat(balance(dayo)).isEqualTo(9_700_000);
    }

    @Test
    void holdsCountAgainstTransfersAndTheDailyLimit() throws Exception {
        var efe = tier("d_efe", "TIER_1");
        var fola = customer("d_fola", "Fola D");
        // ₦45,000 of a ₦50,000 day held by a pending bill: a ₦8,000 transfer must be refused.
        var held = confirm(efe, review(efe, "ZKM-2000-0004", 2_500_000), UUID.randomUUID());
        assertThat(read(held).get("state").asString()).isEqualTo("PENDING");
        String delayed = read(confirm(efe, review(efe, "ZKM-1000-0002", 2_000_000), UUID.randomUUID())).get("id").asString();
        var t = post("/api/v1/customer/transfer-intents", efe, "{\"recipientReference\":\"" + reference(fola)
                + "\",\"amountKobo\":800000}", null);
        String intent = read(t).get("intentId").asString();
        var refused = post("/api/v1/customer/transfer-intents/" + intent + "/confirm", efe, null, UUID.randomUUID().toString());
        assertThat(refused.statusCode()).isEqualTo(422);
        assertThat(read(refused).get("reason").asString()).isEqualTo("LIMIT_DAILY");
        // A definitive failure releases its hold, and the allowance comes back.
        pay.decideAll();
        until(efe, read(held).get("id").asString(), "FAILED");
        until(efe, delayed, "POSTED");
        assertThat(limits(efe).get("activeHoldsKobo").asLong()).isZero();
        assertThat(limits(efe).get("postedTodayKobo").asLong()).isEqualTo(2_000_000);
        assertThat(balance(efe)).isEqualTo(8_000_000);
    }

    @Test
    void repeatedConfirmationOfSuccessSettlesExactlyOnce() throws Exception {
        var gbenga = tier("d_gbenga", "TIER_1");
        pay.loseAllReplies = true;
        var pending = confirm(gbenga, review(gbenga, "ZKM-1000-0001", 100_000), UUID.randomUUID());
        String id = read(pending).get("id").asString();
        // Record a SUCCESS observation directly as the worker would, then race two settlements.
        admin("UPDATE payments.bill_attempt SET lease_until=clock_timestamp()+interval '1 minute' WHERE bill_id='" + id + "'",
              "INSERT INTO payments.bill_observation(bill_id,attempt,outcome) SELECT bill_id,max(attempt),'SUCCESS' "
                      + "FROM payments.bill_attempt WHERE bill_id='" + id + "' GROUP BY bill_id "
                      + "ON CONFLICT (bill_id,attempt) DO UPDATE SET outcome='SUCCESS'");
        var gate = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var a = pool.submit(() -> settle(id, gate));
            var b = pool.submit(() -> settle(id, gate));
            assertThat(a.get(30, TimeUnit.SECONDS)).isEqualTo("POSTED");
            assertThat(b.get(30, TimeUnit.SECONDS)).isEqualTo("POSTED");
        }
        pay.loseAllReplies = false;
        assertThat(entries(id)).isEqualTo(2);
        assertThat(adminLong("SELECT count(*) FROM payments.bill_outbox WHERE bill_id='" + id + "' AND event_type='bill.posted'")).isOne();
        assertThat(balance(gbenga)).isEqualTo(9_900_000);
        // A late FAILED can neither release nor reverse a settled bill.
        try (var c = DriverManager.getConnection(db.getJdbcUrl(), db.getUsername(), db.getPassword());
             var sql = c.createStatement()) {
            sql.execute("SET ROLE zk_bills_worker");
            try (var rows = sql.executeQuery("SELECT payments.release_bill('" + id + "')")) {
                rows.next();
                assertThat(rows.getString(1)).isEqualTo("POSTED");
            }
        }
    }

    private static String settle(String id, CyclicBarrier gate) throws Exception {
        try (var c = DriverManager.getConnection(db.getJdbcUrl(), db.getUsername(), db.getPassword());
             var sql = c.createStatement()) {
            sql.execute("SET ROLE zk_bills_worker");
            gate.await(10, TimeUnit.SECONDS);
            try (var rows = sql.executeQuery("SELECT payments.settle_bill('" + id + "')")) {
                rows.next();
                return rows.getString(1);
            }
        }
    }

    @Test
    void billsArePrivateAndOnlyTheWorkerSettles() throws Exception {
        var hauwa = tier("d_hauwa", "TIER_1");
        var ike = customer("d_ike", "Ike D");
        var r = read(confirm(hauwa, review(hauwa, "ZKM-1000-0001", 100_000), UUID.randomUUID()));
        assertThat(get("/api/v1/customer/bills/" + r.get("id").asString(), ike.cookie()).statusCode()).isEqualTo(404);
        assertThat(read(get("/api/v1/customer/bills", ike.cookie())).get("items").size()).isZero();
        assertThat(read(get("/api/v1/customer/bills", hauwa.cookie())).get("items").size()).isOne();
        // Unverified customers cannot pay bills.
        var refused = confirm(ike, review(ike, "ZKM-1000-0001", 100_000), UUID.randomUUID());
        assertThat(refused.statusCode()).isEqualTo(422);
        assertThat(read(refused).get("reason").asString()).isEqualTo("LIMIT_UNVERIFIED");
        assertThat(post("/api/v1/customer/bill-intents", hauwa, "{\"meterNumber\":\"12345678901\",\"amountKobo\":100}", null)
                .statusCode()).isEqualTo(404);
        try (var c = DriverManager.getConnection(db.getJdbcUrl(), db.getUsername(), db.getPassword());
             var sql = c.createStatement()) {
            sql.execute("SET ROLE zk_customer_approved");
            for (String forbidden : new String[]{"SELECT payments.settle_bill(gen_random_uuid())",
                    "SELECT payments.release_bill(gen_random_uuid())", "UPDATE payments.bill SET state='POSTED'",
                    "SELECT * FROM payments.bills_due(10)"}) {
                assertThat(assertThrows(SQLException.class, () -> sql.execute(forbidden)).getSQLState())
                        .as(forbidden).isEqualTo("42501");
            }
        }
    }
}
