package ng.zubekobo.core;

import java.net.http.HttpResponse;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;

/** Phase H, step 2: account numbers through the real customer API on a disposable database. */
class AccountNumbersHttpTests extends CustomerHttpTest {
    private static final String C = "/api/v1/customer/";

    Session tier1(String username, String display) throws Exception {
        var s = customer(username, display);
        var r = post(C + "verification-applications", s, "{\"requestId\":\"" + UUID.randomUUID()
                + "\",\"targetTier\":\"TIER_1\",\"fixture\":\"DEMO-ID-01\"}", null);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
        return s;
    }

    String number(Session s) throws Exception { return me(s).get("wallet").get("accountNumber").asString(); }

    HttpResponse<String> reviewByNumber(Session s, String number, long kobo) throws Exception {
        return post(C + "transfer-intents", s, "{\"recipientAccountNumber\":\"" + number + "\",\"amountKobo\":" + kobo + "}", null);
    }

    JsonNode statement(Session s) throws Exception { return read(get(C + "statement", s.cookie())); }

    @Test
    void sendTwentyThousandByAccountNumberOnceWithReplayAndBothStatements() throws Exception {
        var ada = tier1("an_ada", "Ada Number");
        var bisi = customer("an_bisi", "Bisi Number"); // unverified: may receive, not send
        String bisiNumber = number(bisi);
        assertThat(bisiNumber).matches("[0-9]{10}");
        assertThat(number(ada)).matches("[0-9]{10}").isNotEqualTo(bisiNumber);
        assertThat(balance(ada)).isEqualTo(10_000_000);
        assertThat(balance(bisi)).isEqualTo(10_000_000);

        var review = reviewByNumber(ada, bisiNumber, 2_000_000);
        assertThat(review.statusCode()).as(review.body()).isEqualTo(201);
        var r = read(review);
        assertThat(r.get("recipientName").asString()).isEqualTo("Bisi Number");
        assertThat(r.get("recipientReference").asString()).isEqualTo("•••• " + bisiNumber.substring(6));
        assertThat(review.body()).doesNotContain(bisiNumber).doesNotContain(reference(bisi));

        String key = UUID.randomUUID().toString();
        String confirm = C + "transfer-intents/" + r.get("intentId").asString() + "/confirm";
        var posted = post(confirm, ada, null, key);
        assertThat(posted.statusCode()).as(posted.body()).isEqualTo(201);
        String transaction = read(posted).get("reference").asString();
        // The same key after a lost reply returns the original decision and posts nothing new.
        var replay = post(confirm, ada, null, key);
        assertThat(replay.statusCode()).isEqualTo(200);
        assertThat(read(replay).get("reference").asString()).isEqualTo(transaction);

        assertThat(balance(ada)).isEqualTo(8_000_000);
        assertThat(balance(bisi)).isEqualTo(12_000_000);
        assertThat(adminLong("SELECT count(*) FROM payments.payment WHERE reference = '" + transaction + "'")).isEqualTo(1);
        assertThat(adminLong("SELECT count(*) FROM payments.entry e JOIN payments.payment p ON p.id = e.payment_id "
                + "WHERE p.reference = '" + transaction + "'")).as("two opposite posted lines").isEqualTo(2);
        assertThat(adminLong("SELECT coalesce(sum(e.delta_kobo), 0) FROM payments.entry e JOIN payments.payment p "
                + "ON p.id = e.payment_id WHERE p.reference = '" + transaction + "'")).isZero();
        var inbox = read(get(C + "inbox", bisi.cookie()));
        var payments = new java.util.ArrayList<JsonNode>();
        inbox.get("items").forEach(i -> { if ("PAYMENTS".equals(i.get("source").asString())) payments.add(i); });
        assertThat(payments).as("one recipient notification (security alerts aside)").hasSize(1);
        assertThat(payments.getFirst().get("kind").asString()).isEqualTo("TRANSFER_RECEIVED");

        var sent = statement(ada).get("items").get(0);
        assertThat(sent.get("deltaKobo").asLong()).isEqualTo(-2_000_000);
        assertThat(sent.get("reference").asString()).isEqualTo(transaction);
        assertThat(sent.get("detail").asString()).startsWith("•••• " + bisiNumber.substring(6));
        var received = statement(bisi).get("items").get(0);
        assertThat(received.get("deltaKobo").asLong()).isEqualTo(2_000_000);
        assertThat(received.get("reference").asString()).isEqualTo(transaction);
        assertThat(received.get("detail").asString()).doesNotContain(number(ada));
        // Statements still add up to the balance.
        for (var s : new Session[]{ada, bisi}) {
            long sum = 0;
            for (var line : statement(s).get("items")) sum += line.get("deltaKobo").asLong();
            assertThat(sum).isEqualTo(balance(s));
        }
        // The receipt shows the masked number too.
        var receipt = read(get(C + "payments/" + read(posted).get("id").asString(), ada.cookie()));
        assertThat(receipt.get("counterpartyReference").asString()).isEqualTo("•••• " + bisiNumber.substring(6));

        // The unverified recipient can review but is declined at confirmation, as before.
        var back = read(reviewByNumber(bisi, number(ada), 100_000));
        var declined = post(C + "transfer-intents/" + back.get("intentId").asString() + "/confirm", bisi, null,
                UUID.randomUUID().toString());
        assertThat(declined.statusCode()).isEqualTo(422);
        assertThat(read(declined).get("reason").asString()).isEqualTo("LIMIT_UNVERIFIED");
    }

    @Test
    void numbersAreValidatedStrictlyAndLookupsLeakNothing() throws Exception {
        var ada = tier1("an_val", "Val Sender");
        var bisi = customer("an_val2", "Val Recipient");
        String good = number(bisi);
        for (String bad : new String[]{"080 462 5193", "08046251", "080462519300", "+804625193", "8.04625193e9",
                "０８０４６２５１９３", " " + good, good + " ", "abcdefghij", ""}) {
            assertThat(reviewByNumber(ada, bad, 100).statusCode()).as("'" + bad + "'").isEqualTo(400);
        }
        // A number sent as a JSON number is refused (it would lose leading zeros).
        assertThat(post(C + "transfer-intents", ada, "{\"recipientAccountNumber\":" + Long.parseLong(good)
                + ",\"amountKobo\":100}", null).statusCode()).isEqualTo(400);
        // Exactly one destination.
        assertThat(post(C + "transfer-intents", ada, "{\"recipientAccountNumber\":\"" + good + "\",\"recipientReference\":\""
                + reference(bisi) + "\",\"amountKobo\":100}", null).statusCode()).isEqualTo(400);
        assertThat(post(C + "transfer-intents", ada, "{\"amountKobo\":100}", null).statusCode()).isEqualTo(400);
        // Yourself, and an unknown number with a neutral answer.
        assertThat(read(reviewByNumber(ada, number(ada), 100)).get("code").asString()).isEqualTo("SELF_TRANSFER");
        String unknown = good.equals("0000000001") ? "0000000002" : "0000000001";
        var missing = reviewByNumber(ada, unknown, 100);
        assertThat(missing.statusCode()).isEqualTo(404);
        assertThat(missing.body()).doesNotContain(unknown);
        // Lookups are budgeted per customer: 30 in ten minutes, found or not.
        long used = adminLong("SELECT count(*) FROM payments.number_lookup l JOIN identity.customer_profile p "
                + "ON p.customer_id = l.customer_id WHERE p.username = 'an_val'");
        for (long i = used; i < 30; i++) assertThat(reviewByNumber(ada, unknown, 100).statusCode()).isEqualTo(404);
        assertThat(reviewByNumber(ada, good, 100).statusCode()).isEqualTo(429);
        assertThat(reviewByNumber(ada, unknown, 100).statusCode()).isEqualTo(429);
        // Someone else's budget is untouched.
        var other = tier1("an_val3", "Val Other");
        assertThat(reviewByNumber(other, good, 100).statusCode()).isEqualTo(201);
        // Without a session nothing resolves.
        assertThat(post(C + "transfer-intents", new Session("", "x"), "{\"recipientAccountNumber\":\"" + good
                + "\",\"amountKobo\":100}", null).statusCode()).isIn(401, 403);
    }

    @Test
    void savedRecipientsByNumberAndOldEntriesShowNumbers() throws Exception {
        var ada = tier1("an_save", "Save Sender");
        var bisi = customer("an_save2", "Save Bisi");
        var tolu = customer("an_save3", "Save Tolu");
        var byReference = post(C + "beneficiaries", ada, "{\"reference\":\"" + reference(bisi) + "\",\"nickname\":\"Bisi\"}",
                UUID.randomUUID().toString());
        assertThat(byReference.statusCode()).isEqualTo(201);
        var byNumber = post(C + "beneficiaries", ada, "{\"accountNumber\":\"" + number(tolu) + "\",\"nickname\":\"Tolu\"}",
                UUID.randomUUID().toString());
        assertThat(byNumber.statusCode()).as(byNumber.body()).isEqualTo(201);
        var again = post(C + "beneficiaries", ada, "{\"accountNumber\":\"" + number(bisi) + "\",\"nickname\":\"Bisi again\"}",
                UUID.randomUUID().toString());
        assertThat(again.statusCode()).as("already saved by reference").isEqualTo(200);
        assertThat(read(again).get("id").asString()).isEqualTo(read(byReference).get("id").asString());
        assertThat(post(C + "beneficiaries", ada, "{\"accountNumber\":\"0000000003\",\"nickname\":\"Nobody\"}",
                UUID.randomUUID().toString()).statusCode()).isIn(404, 201); // 201 only if that number happens to exist
        assertThat(post(C + "beneficiaries", ada, "{\"accountNumber\":\"" + number(ada) + "\",\"nickname\":\"Me\"}",
                UUID.randomUUID().toString()).statusCode()).isEqualTo(422);
        assertThat(post(C + "beneficiaries", ada, "{\"accountNumber\":\"12 34\",\"nickname\":\"Bad\"}",
                UUID.randomUUID().toString()).statusCode()).isEqualTo(400);
        var items = read(get(C + "beneficiaries", ada.cookie())).get("items");
        for (var item : items) {
            String expected = item.get("nickname").asString().equals("Bisi") ? number(bisi) : number(tolu);
            if (item.get("nickname").asString().equals("Nobody")) continue;
            assertThat(item.get("accountNumber").asString()).isEqualTo(expected);
        }
    }

    @Test
    void ownNumberIsStableAndOnlyForItsOwner() throws Exception {
        var ada = customer("an_own", "Own Number");
        String first = number(ada);
        var again = signIn("an_own", passwords.get("an_own"));
        assertThat(number(again)).isEqualTo(first);
        var tier = post(C + "verification-applications", ada, "{\"requestId\":\"" + UUID.randomUUID()
                + "\",\"targetTier\":\"TIER_1\",\"fixture\":\"DEMO-ID-01\"}", null);
        assertThat(tier.statusCode()).isEqualTo(200);
        assertThat(number(ada)).as("survives a tier upgrade").isEqualTo(first);
        assertThat(get(C + "me", null).statusCode()).isEqualTo(401);
    }
}
