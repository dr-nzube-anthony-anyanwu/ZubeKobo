package ng.zubekobo.core;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import static org.assertj.core.api.Assertions.assertThat;

class HistoryTests extends CoreHttpTest {
    private String post(Wallet wallet, String amount) throws Exception {
        var result = send(wallet, UUID.randomUUID(), body(wallet, amount));
        assertThat(result.statusCode()).isEqualTo(201);
        return json.readTree(result.body()).get("id").asString();
    }

    private JsonNode read(Wallet wallet, String path, int status) throws Exception {
        var result = call(path, wallet.cookie, null, null);
        assertThat(result.statusCode()).isEqualTo(status);
        assertThat(result.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
        assertThat(result.headers().firstValue("X-Trace-Id")).isPresent();
        var payload = json.readTree(result.body());
        if (status >= 400) {
            assertThat(payload.required("traceId").asString()).isEqualTo(result.headers().firstValue("X-Trace-Id").orElseThrow());
            assertThat(payload.required("retryable").asBoolean()).isFalse();
        }
        return payload;
    }

    @Test
    void bothAccountsReferToOneSimulatedReceiptAndTwoSignedLines() throws Exception {
        var a = open();
        String id = post(a, "2000000");
        String path = "transfers/" + id;
        var detail = read(a, path, 200);
        assertThat(detail.get("state").asString()).isEqualTo("POSTED");
        var receipt = detail.get("receipt");
        assertThat(receipt.get("reference").asString()).isEqualTo(id);
        assertThat(receipt.get("amountKobo").asLong()).isEqualTo(2_000_000);
        assertThat(receipt.get("feeKobo").asLong()).isZero();
        assertThat(receipt.get("sender").asString()).isEqualTo("Ada");
        assertThat(receipt.get("recipient").asString()).isEqualTo("Emeka");
        assertThat(receipt.get("simulated").asBoolean()).isTrue();
        assertThat(receipt.get("createdAt").asString()).endsWith("Z");
        assertThat(read(a, path, 200)).isEqualTo(detail);
        var lines = read(a, path + "/ledger", 200).get("lines");
        assertThat(lines.size()).isEqualTo(2);
        for (int i = 0; i < 2; i++) {
            String account = i == 0 ? a.account : a.beneficiary;
            long delta = i == 0 ? -2_000_000L : 2_000_000L;
            assertThat(lines.get(i).get("accountId").asString()).isEqualTo(account);
            assertThat(lines.get(i).get("deltaKobo").asLong()).isEqualTo(delta);
            var items = read(a,"accounts/" + account + "/history",200).get("items");
            assertThat(items.size()).isOne();
            assertThat(items.get(0).get("id").asString()).isEqualTo(id);
            assertThat(items.get(0).get("deltaKobo").asLong()).isEqualTo(delta);
        }
    }

    @Test
    void declinesAreVisibleWithoutAReceiptOrPostedActivity() throws Exception {
        var a = open();
        var reply = send(a, UUID.randomUUID(), body(a,"10000001"));
        assertThat(reply.statusCode()).isEqualTo(422);
        String path = "transfers/" + json.readTree(reply.body()).get("id").asString();
        var detail = read(a, path, 200);
        assertThat(detail.get("state").asString()).isEqualTo("DECLINED");
        assertThat(detail.get("reason").asString()).isEqualTo("INSUFFICIENT_FUNDS");
        assertThat(detail.get("receipt").isNull()).isTrue();
        assertThat(read(a,path + "/ledger",200).get("lines").size()).isZero();
        for (String account : new String[]{a.account,a.beneficiary}) {
            var page = read(a,"accounts/" + account + "/history",200);
            assertThat(page.get("items").size()).isZero();
            assertThat(page.get("nextCursor").isNull()).isTrue();
        }
    }

    @Test
    void paginationSurvivesNewPostingsAndRejectsCursorReuse() throws Exception {
        var a = open();
        var b = open();
        String path = "accounts/" + a.account + "/history";
        String oldest = post(a, "1");
        String middle = post(a, "2");
        String latest = post(a, "3");
        var first = read(a,path + "?limit=2",200);
        assertThat(first.get("items").size()).isEqualTo(2);
        assertThat(first.get("items").get(0).get("id").asString()).isEqualTo(latest);
        assertThat(first.get("items").get(1).get("id").asString()).isEqualTo(middle);
        String cursor = first.get("nextCursor").asString();
        post(a,"4");
        var next = read(a,path + "?cursor=" + cursor,200);
        assertThat(next.get("items").size()).isOne();
        assertThat(next.get("items").get(0).get("id").asString()).isEqualTo(oldest);
        assertThat(next.get("nextCursor").isNull()).isTrue();
        read(a, "accounts/" + a.beneficiary + "/history?cursor=" + cursor,400);
        read(b, "accounts/" + b.account + "/history?cursor=" + cursor,400);
        read(a, path + "?cursor=" + (cursor.startsWith("A") ? "B" : "A") + cursor.substring(1),400);
        for (String query : new String[]{"limit=0","limit=51","limit=x","limit=1&limit=2",
                "cursor=", "cursor=broken","offset=1","cursor=x&cursor=y"}) {
            read(a,path + "?" + query,400);
        }
        read(a,path + "?limit=50",200);
        read(a,"transfers/" + oldest + "?limit=1",400);
        read(a,"accounts/" + a.account + "?cursor=" + cursor,400);
    }

    @Test
    void timestampTiesUseThePaymentIdAsAStableSecondKey() throws Exception {
        var a = open();
        var one = post(a, "100");
        var two = post(a, "200");
        // Only the disposable fixture owner can set identical times.
        try (var admin = db.createConnection(""); var update = admin.prepareStatement(
                "UPDATE payment SET created_at=now() WHERE source_id=?")) {
            update.setObject(1, UUID.fromString(a.account));
            assertThat(update.executeUpdate()).isEqualTo(2);
        }
        String path = "accounts/" + a.account + "/history?limit=1";
        var first = read(a,path,200);
        var second = read(a,path + "&cursor=" + first.get("nextCursor").asString(),200);
        assertThat(first.get("items").get(0).get("id").asString()).isEqualTo(one.compareTo(two)>0 ? one : two);
        assertThat(second.get("items").get(0).get("id").asString()).isEqualTo(one.compareTo(two)>0 ? two : one);
        assertThat(second.get("nextCursor").isNull()).isTrue();
    }

    @Test
    void expiryBlocksAllThreeReads() throws Exception {
        var a = open();
        String path = "transfers/" + post(a, "1");
        try (var admin = db.createConnection(""); var update = admin.prepareStatement("""
                UPDATE demo_session SET created_at=now()-interval '30 minutes', expires_at=now()
                WHERE id=(SELECT session_id FROM account WHERE id=?)
                """)) {
            update.setObject(1, UUID.fromString(a.account));
            assertThat(update.executeUpdate()).isOne();
        }
        read(a, path, 401);
        read(a, path + "/ledger", 401);
        read(a, "accounts/" + a.account + "/history", 401);
    }

    @Test
    void foreignAndUnknownObjectsAreIndistinguishableAndResetRevokesAccess() throws Exception {
        var a = open();
        var b = open();
        String id = post(a, "1");
        var replacement = new Wallet(call("sessions/reset", b.cookie, b.csrf, origin()), json);
        var paths = new String[]{"transfers/" + id, "transfers/" + id + "/ledger",
                "accounts/" + a.account + "/history?limit=1"};
        for (String path : paths) {
            var foreign = read(replacement,path,404);
            String missing = path.replace(id,UUID.randomUUID().toString()).replace(a.account,UUID.randomUUID().toString());
            assertThat(read(replacement,missing,404).get("code")).isEqualTo(foreign.get("code"));
            assertThat(foreign.get("code").asString()).isEqualTo("NOT_FOUND");
            assertThat(foreign.has("receipt") || foreign.has("items") || foreign.has("lines")).isFalse();
            assertThat(call(path,null,null,null).statusCode()).isEqualTo(401);
        }
        var fresh = new Wallet(call("sessions/reset", a.cookie, a.csrf, origin()), json);
        for (String path : paths) {
            read(a,path,401);
            read(fresh,path,404);
        }
    }
}
