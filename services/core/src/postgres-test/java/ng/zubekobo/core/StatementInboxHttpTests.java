package ng.zubekobo.core;

import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashSet;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;

/** Phase G: unified statement, period statement, saved recipients and the notifications inbox. */
@TestPropertySource(properties = {"zubekobo.bills.enabled=true", "zubekobo.bills.poll-ms=200"})
class StatementInboxHttpTests extends CustomerHttpTest {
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

    private static final String C = "/api/v1/customer/";
    private static final String TODAY = LocalDate.now(ZoneId.of("Africa/Lagos")).toString();

    // ---- helpers ---------------------------------------------------------------------------------

    Session tiered(String username, String display, String tier) throws Exception {
        var s = customer(username, display);
        var r = post(C + "verification-applications", s, "{\"requestId\":\"" + UUID.randomUUID()
                + "\",\"targetTier\":\"TIER_1\",\"fixture\":\"DEMO-ID-01\"}", null);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        if (!"TIER_1".equals(tier)) {
            admin("UPDATE verify.customer_tier SET tier='" + tier + "' WHERE customer_id=(SELECT customer_id FROM "
                    + "identity.customer_profile WHERE username='" + username + "')");
        }
        return s;
    }

    void send(Session s, String reference, long kobo) throws Exception {
        var intent = post(C + "transfer-intents", s, "{\"recipientReference\":\"" + reference + "\",\"amountKobo\":" + kobo + "}", null);
        assertThat(intent.statusCode()).as(intent.body()).isEqualTo(201);
        var done = post(C + "transfer-intents/" + read(intent).get("intentId").asString() + "/confirm", s, null,
                UUID.randomUUID().toString());
        assertThat(read(done).get("state").asString()).isEqualTo("POSTED");
    }

    String bill(Session s, String meter, long kobo) throws Exception {
        var intent = post(C + "bill-intents", s, "{\"meterNumber\":\"" + meter + "\",\"amountKobo\":" + kobo + "}", null);
        assertThat(intent.statusCode()).as(intent.body()).isEqualTo(201);
        var done = post(C + "bill-intents/" + read(intent).get("intentId").asString() + "/confirm", s, null,
                UUID.randomUUID().toString());
        assertThat(done.statusCode()).as(done.body()).isIn(200, 201, 202);
        return read(done).get("id").asString();
    }

    void billSettles(Session s, String id, String state) throws Exception {
        for (int i = 0; i < 100; i++) {
            if (state.equals(read(get(C + "bills/" + id, s.cookie())).get("state").asString())) return;
            Thread.sleep(100);
        }
        throw new AssertionError("bill did not reach " + state);
    }

    JsonNode statement(Session s, String query) throws Exception {
        var r = get(C + "statement" + query, s.cookie());
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return read(r);
    }

    JsonNode inbox(Session s) throws Exception {
        var r = get(C + "inbox", s.cookie());
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return read(r);
    }

    HttpResponse<String> save(Session s, String reference, String nickname, UUID key) throws Exception {
        return post(C + "beneficiaries", s, json.writeValueAsString(json.createObjectNode()
                .put("reference", reference).put("nickname", nickname)), key.toString());
    }

    // ---- tests -----------------------------------------------------------------------------------

    @Test
    void oneStatementForEverythingThatAgreesWithTheBalance() throws Exception {
        var ada = tiered("g_ada", "Ada Statement", "TIER_2");
        var bisi = tiered("g_bisi", "Bisi Receiver", "TIER_1");
        send(ada, reference(bisi), 500_000);
        billSettles(ada, bill(ada, "ZKM-1000-0001", 200_000), "POSTED");
        String failed = bill(ada, "ZKM-1000-0003", 100_000);
        for (int i = 0; i < 100 && "RESERVED".equals(read(get(C + "bills/" + failed, ada.cookie())).get("state").asString()); i++) {
            Thread.sleep(100);
        }
        var goal = post(C + "savings", ada, "{\"name\":\"School fees\",\"targetKobo\":1000000}", null);
        assertThat(post(C + "savings/" + read(goal).get("id").asString() + "/deposits", ada, "{\"amountKobo\":300000}",
                UUID.randomUUID().toString()).statusCode()).isEqualTo(201);
        var quote = post(C + "loan-quotes", ada, "{\"principalKobo\":3000000,\"months\":3}", null);
        var loan = post(C + "loan-quotes/" + read(quote).get("id").asString() + "/accept", ada, null, UUID.randomUUID().toString());
        assertThat(loan.statusCode()).as(loan.body()).isEqualTo(201);
        String loanId = read(get(C + "loans", ada.cookie())).get("active").get("id").asString();
        assertThat(post(C + "loans/" + loanId + "/repayments", ada, "{\"amountKobo\":1000000}",
                UUID.randomUUID().toString()).statusCode()).isEqualTo(201);

        // Everything in one list, newest first, and the posted changes sum to the balance.
        var items = statement(ada, "").get("items");
        var kinds = new ArrayList<String>();
        long sum = 0;
        for (var item : items) {
            kinds.add(item.get("kind").asString());
            sum += item.get("deltaKobo").asLong();
        }
        assertThat(kinds).containsExactly("LOAN_REPAYMENT", "LOAN_DISBURSEMENT", "SAVINGS_DEPOSIT", "BILL", "BILL",
                "TRANSFER_OUT", "OPENING");
        assertThat(sum).isEqualTo(balance(ada));
        assertThat(items.get(0).get("title").asString()).isEqualTo("Loan repayment");
        assertThat(items.get(2).get("title").asString()).isEqualTo("Saved to School fees");
        assertThat(items.get(5).get("title").asString()).isEqualTo("To Bisi Receiver");
        assertThat(items.get(5).get("deltaKobo").asLong()).isEqualTo(-500_000);
        var failedLine = items.get(3).get("status").asString().equals("FAILED") ? items.get(3) : items.get(4);
        assertThat(failedLine.get("status").asString()).isEqualTo("FAILED");
        assertThat(failedLine.get("deltaKobo").asLong()).as("a failed bill moves nothing").isZero();

        // Filters, search by name or naira amount, and paging without gaps or repeats.
        assertThat(statement(ada, "?group=BILLS").get("items").size()).isEqualTo(2);
        assertThat(statement(ada, "?group=LOANS").get("items").size()).isEqualTo(2);
        assertThat(statement(ada, "?q=bisi").get("items").size()).isOne();
        assertThat(statement(ada, "?q=5%2C000").get("items").get(0).get("kind").asString()).isEqualTo("TRANSFER_OUT");
        assertThat(statement(ada, "?q=100%25").get("items").size()).as("wildcards are literal").isZero();
        assertThat(statement(ada, "?from=" + TODAY + "&to=" + TODAY).get("items").size()).isEqualTo(7);
        assertThat(get(C + "statement?group=STOCKS", ada.cookie()).statusCode()).isEqualTo(400);
        assertThat(get(C + "statement?from=2026-13-40", ada.cookie()).statusCode()).isEqualTo(400);
        assertThat(get(C + "statement?colour=red", ada.cookie()).statusCode()).isEqualTo(400);
        var seen = new HashSet<String>();
        String cursor = null;
        int pages = 0;
        do {
            var page = statement(ada, "?limit=3" + (cursor == null ? "" : "&cursor=" + cursor));
            for (var item : page.get("items")) assertThat(seen.add(item.get("id").asString())).isTrue();
            cursor = page.get("nextCursor").isNull() ? null : page.get("nextCursor").asString();
            pages++;
        } while (cursor != null && pages < 10);
        assertThat(seen).hasSize(7);

        // The recipient sees only the opening credit and the money received.
        var bisiItems = statement(bisi, "").get("items");
        assertThat(bisiItems.size()).isEqualTo(2);
        assertThat(bisiItems.get(0).get("title").asString()).isEqualTo("From Ada Statement");
        assertThat(bisiItems.get(0).get("deltaKobo").asLong()).isEqualTo(500_000);

        // Period statement: opening and closing balances from posted lines only.
        var period = read(get(C + "statement/period?from=" + TODAY + "&to=" + TODAY, ada.cookie()));
        assertThat(period.get("openingKobo").asLong()).isZero();
        assertThat(period.get("closingKobo").asLong()).isEqualTo(balance(ada));
        assertThat(period.get("lines").size()).isEqualTo(7);
        assertThat(period.get("lines").get(0).get("kind").asString()).isEqualTo("OPENING");
        assertThat(period.get("walletReference").asString()).isEqualTo(reference(ada));
        assertThat(period.get("truncated").asBoolean()).isFalse();
        String tomorrow = LocalDate.parse(TODAY).plusDays(1).toString();
        var later = read(get(C + "statement/period?from=" + tomorrow + "&to=" + tomorrow, ada.cookie()));
        assertThat(later.get("openingKobo").asLong()).isEqualTo(balance(ada));
        assertThat(later.get("lines").size()).isZero();
        assertThat(get(C + "statement/period?from=" + tomorrow + "&to=" + TODAY, ada.cookie()).statusCode()).isEqualTo(400);
        assertThat(get(C + "statement/period?from=2025-01-01&to=" + TODAY, ada.cookie()).statusCode())
                .as("at most one year").isEqualTo(400);
    }

    @Test
    void savedRecipientsBelongToTheirOwnerOnly() throws Exception {
        var tolu = tiered("g_tolu", "Tolu Saver", "TIER_1");
        var kemi = tiered("g_kemi", "Kemi Payee", "TIER_1");
        var key = UUID.randomUUID();
        var saved = save(tolu, reference(kemi).toLowerCase(), "Kemi (sister)", key);
        assertThat(saved.statusCode()).as(saved.body()).isEqualTo(201);
        String id = read(saved).get("id").asString();
        assertThat(save(tolu, reference(kemi), "Kemi (sister)", key).statusCode()).as("replay").isEqualTo(200);
        assertThat(save(tolu, reference(kemi), "Someone else", key).statusCode()).as("key reuse").isEqualTo(409);
        assertThat(save(tolu, reference(kemi), "Again", UUID.randomUUID()).statusCode()).as("already saved").isEqualTo(200);
        assertThat(save(tolu, reference(tolu), "Me", UUID.randomUUID()).statusCode()).isEqualTo(422);
        assertThat(save(tolu, "ZK-" + "0".repeat(32), "Nobody", UUID.randomUUID()).statusCode()).isEqualTo(404);
        assertThat(save(tolu, reference(kemi), " ", UUID.randomUUID()).statusCode()).isIn(400, 422);
        assertThat(post(C + "beneficiaries", tolu, "{\"reference\":\"x\",\"nickname\":\"y\"}", null).statusCode())
                .as("needs a request key").isEqualTo(400);

        var list = read(get(C + "beneficiaries", tolu.cookie())).get("items");
        assertThat(list.size()).isOne();
        assertThat(list.get(0).get("nickname").asString()).isEqualTo("Kemi (sister)");
        assertThat(list.get(0).get("name").asString()).isEqualTo("Kemi Payee");
        assertThat(list.get(0).get("reference").asString()).isEqualTo(reference(kemi));

        assertThat(read(get(C + "beneficiaries", kemi.cookie())).get("items").size()).isZero();
        assertThat(post(C + "beneficiaries/" + id + "/remove", kemi, null, null).statusCode()).isEqualTo(404);
        assertThat(post(C + "beneficiaries/" + id + "/remove", tolu, null, null).statusCode()).isEqualTo(204);
        assertThat(post(C + "beneficiaries/" + id + "/remove", tolu, null, null).statusCode()).isEqualTo(404);
        assertThat(read(get(C + "beneficiaries", tolu.cookie())).get("items").size()).isZero();
        assertThat(save(tolu, reference(kemi), "Kemi", UUID.randomUUID()).statusCode()).isEqualTo(201);
        assertThat(adminLong("SELECT count(*) FROM payments.beneficiary")).as("removal keeps the row").isEqualTo(2);
    }

    @Test
    void theInboxCollectsMoneyBillsVerificationAndRepaymentReminders() throws Exception {
        var femi = tiered("g_femi", "Femi Sender", "TIER_2");
        var gbenga = tiered("g_gbenga", "Gbenga Inbox", "TIER_1");
        send(femi, reference(gbenga), 250_000);
        billSettles(femi, bill(femi, "ZKM-1000-0001", 100_000), "POSTED");

        var box = inbox(gbenga);
        assertThat(box.get("unread").asInt()).isEqualTo(3);  // money received, the Tier 1 decision and the new-PIN alert
        var kinds = new ArrayList<String>();
        box.get("items").forEach(i -> kinds.add(i.get("kind").asString()));
        assertThat(kinds).contains("TRANSFER_RECEIVED", "APPROVED");
        var received = box.get("items").get(kinds.indexOf("TRANSFER_RECEIVED"));
        assertThat(received.get("amountKobo").asLong()).isEqualTo(250_000);
        assertThat(received.get("detail").asString()).isEqualTo("From Femi Sender");
        assertThat(inbox(femi).toString()).contains("BILL_PAID").doesNotContain("TRANSFER_RECEIVED");

        // Read one, then everything. Another customer cannot read yours.
        String id = received.get("id").asString();
        assertThat(post(C + "inbox/" + id + "/read", femi, null, null).statusCode()).isEqualTo(404);
        assertThat(post(C + "inbox/" + id + "/read", gbenga, null, null).statusCode()).isEqualTo(204);
        assertThat(inbox(gbenga).get("unread").asInt()).isEqualTo(2);
        var all = post(C + "inbox/read-all", gbenga, null, null);
        assertThat(all.statusCode()).isEqualTo(200);
        assertThat(inbox(gbenga).get("unread").asInt()).isZero();
        assertThat(read(get(C + "verification", gbenga.cookie())).get("notices").size())
                .as("reading the inbox clears the dashboard notice too").isZero();

        // A repayment due within seven days appears as a reminder until it is paid.
        var quote = post(C + "loan-quotes", femi, "{\"principalKobo\":3000000,\"months\":3}", null);
        assertThat(post(C + "loan-quotes/" + read(quote).get("id").asString() + "/accept", femi, null,
                UUID.randomUUID().toString()).statusCode()).isEqualTo(201);
        assertThat(inbox(femi).get("reminders").size()).isZero();
        admin("UPDATE payments.loan_installment SET due_date = (now() AT TIME ZONE 'Africa/Lagos')::date + 2 WHERE number = 1");
        var reminders = inbox(femi).get("reminders");
        assertThat(reminders.size()).isOne();
        assertThat(reminders.get(0).get("kind").asString()).isEqualTo("LOAN_DUE");
        assertThat(reminders.get(0).get("amountKobo").asLong()).isEqualTo(1_000_000);
    }

    @Test
    void signedOutAndForgedRequestsAreRefusedAndTablesAreNotWritable() throws Exception {
        for (String path : new String[]{"statement", "statement/period?from=" + TODAY + "&to=" + TODAY, "beneficiaries", "inbox"}) {
            assertThat(get(C + path, null).statusCode()).as(path).isEqualTo(401);
        }
        var yemi = tiered("g_yemi", "Yemi Guard", "TIER_1");
        var noProof = new Session(yemi.cookie(), "x".repeat(43));
        assertThat(post(C + "inbox/read-all", noProof, null, null).statusCode()).isEqualTo(403);
        assertThat(post(C + "beneficiaries", noProof, "{\"reference\":\"x\",\"nickname\":\"y\"}",
                UUID.randomUUID().toString()).statusCode()).isEqualTo(403);
        for (String forged : new String[]{
                "INSERT INTO payments.notification(customer_id,kind,subject,amount_kobo,detail) "
                        + "SELECT customer_id,'TRANSFER_RECEIVED',gen_random_uuid(),1,'x' FROM identity.customer_profile LIMIT 1",
                "UPDATE payments.beneficiary SET removed_at = now()",
                "SELECT * FROM payments.statement_lines(gen_random_uuid())"}) {
            try {
                admin("SET ROLE zk_customer_approved", forged);
                throw new AssertionError("allowed: " + forged);
            } catch (java.sql.SQLException expected) {
                assertThat(expected.getSQLState()).isEqualTo("42501");
            }
        }
    }
}
