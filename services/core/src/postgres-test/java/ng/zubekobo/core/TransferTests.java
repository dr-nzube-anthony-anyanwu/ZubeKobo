package ng.zubekobo.core;

import java.net.URI;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.UUID;
import java.util.List;
import java.util.ArrayList;
import java.util.concurrent.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;

class TransferTests extends CoreHttpTest {
    @Autowired TransferStore transfers;
    @Autowired JdbcTemplate sql;
    @Autowired PlatformTransactionManager manager;
    void balances(Wallet wallet, long ada, long emeka) throws Exception {
        var rows = json.readTree(call("accounts", wallet.cookie, null, null).body());
        assertThat(rows.get(0).get("availableKobo").asLong()).isEqualTo(ada);
        assertThat(rows.get(1).get("postedKobo").asLong()).isEqualTo(emeka);
    }

    @Test
    void postsOnceAndDeclinesWithoutMovingMoney() throws Exception {
        var a = open();
        var key = UUID.randomUUID();
        String body = body(a, "2000000");
        var posted = send(a, key, body);
        assertThat(posted.statusCode()).isEqualTo(201);
        var receipt = json.readTree(posted.body());
        assertThat(receipt.get("state").asString()).isEqualTo("POSTED");
        assertThat(receipt.get("amountKobo").asLong()).isEqualTo(2_000_000);
        var retry = send(a, key, body.replace(a.account, a.account.toUpperCase()));
        assertThat(retry.statusCode()).isEqualTo(200);
        assertThat(json.readTree(retry.body())).isEqualTo(receipt);
        assertThat(send(a, key, body(a, "2000001")).statusCode()).isEqualTo(409);
        var declineKey = UUID.randomUUID();
        var declined = send(a, declineKey, body(a, "8000001"));
        assertThat(declined.statusCode()).isEqualTo(422);
        assertThat(json.readTree(declined.body()).get("state").asString()).isEqualTo("DECLINED");
        assertThat(send(a, declineKey, body(a, "8000001")).body()).isEqualTo(declined.body());
        balances(a, 8_000_000, 5_000_000);
        assertThat(send(a, UUID.randomUUID(), body(a, "8000000")).statusCode()).isEqualTo(201);
        assertThat(send(a, UUID.randomUUID(), body(a, "1")).statusCode()).isEqualTo(422);
        balances(a, 0, 13_000_000);
        assertThat(sql.queryForObject("SELECT count(*) FROM ledger_issue", Integer.class)).isZero();
    }

    @Test
    void rejectsInvalidOrForeignInstructionsBeforeAnyPosting() throws Exception {
        var a = open();
        var b = open();
        UUID key = UUID.randomUUID();
        String valid = body(a, "1");
        for (var value : List.of("0", "-1", "0.1", "1e3", "100000001", "9223372036854775808", "\"1\"")) {
            assertThat(send(a, key, body(a, value)).statusCode()).as(value).isEqualTo(422);
        }
        assertThat(send(a, key, valid.replace("NGN","USD")).statusCode()).isEqualTo(422);
        assertThat(send(a, key, valid.replace("INTERNAL","PROVIDER")).statusCode()).isEqualTo(422);
        assertThat(send(a, key, valid.replace(a.account,a.beneficiary)).statusCode()).isEqualTo(422);
        assertThat(send(a, key, valid.replace("{","{\"extra\":1,")).statusCode()).isEqualTo(400);
        assertThat(send(a, key, valid.replace("{","{\"amountKobo\":1,")).statusCode()).isEqualTo(400);
        assertThat(send(a, key, valid + " ".repeat(16384)).statusCode()).isEqualTo(413);
        assertThat(send(b, key, valid).statusCode()).isEqualTo(404);
        assertThat(send(a, key, valid.replace(a.beneficiary,b.beneficiary)).statusCode()).isEqualTo(404);
        assertThat(send(a, key, body(b,"1").replace(b.account,a.beneficiary)
                .replace(b.beneficiary,a.account)).statusCode()).isEqualTo(404);
        balances(a, 10_000_000, 3_000_000);
        assertThat(send(a, key, valid).statusCode()).isEqualTo(201);
        assertThat(send(b, key, body(b,"1")).statusCode()).isEqualTo(201);
    }

    @Test
    void duplicateProofsCannotPostOrReset() throws Exception {
        var a = open();
        var key = UUID.randomUUID();
        for (String path : List.of("transfers", "sessions/reset")) {
            for (boolean validFirst : List.of(true, false)) {
                var request = HttpRequest.newBuilder(URI.create(origin() + "/api/v1/" + path))
                        .timeout(Duration.ofSeconds(10))
                        .header("Origin", origin()).header("Cookie", a.cookie)
                        .header("X-CSRF-Token", validFirst ? a.csrf : "invalid")
                        .header("X-CSRF-Token", validFirst ? "invalid" : a.csrf);
                if (path.equals("transfers")) {
                    request.header("Idempotency-Key", key.toString()).header("Content-Type", "application/json")
                            .POST(HttpRequest.BodyPublishers.ofString(body(a, "100")));
                } else {
                    request.POST(HttpRequest.BodyPublishers.noBody());
                }
                var result = client.send(request.build(), HttpResponse.BodyHandlers.ofString());
                assertThat(result.statusCode()).as(path).isEqualTo(403);
                assertThat(result.headers().firstValue("Set-Cookie").isEmpty()).isTrue();
                var error = json.readTree(result.body());
                assertThat(error.required("code").asString()).isEqualTo("FORBIDDEN");
                assertThat(error.required("retryable").asBoolean()).isFalse();
                assertThat(error.required("traceId").asString()).isEqualTo(result.headers().firstValue("X-Trace-Id").orElseThrow());
            }
        }
        assertThat(call("accounts", a.cookie, null, null).statusCode()).isEqualTo(200);
        balances(a, 10_000_000, 3_000_000);
        assertThat(send(a, key, body(a, "100")).statusCode()).isEqualTo(201);
    }

    @Test
    void protectsCommandsEvenWhenReplayingAnExistingKey() throws Exception {
        var a = open();
        var key = UUID.randomUUID();
        String body = body(a, "1");
        assertThat(submit(a, "bad", body, origin(), a.csrf).statusCode()).isEqualTo(400);
        assertThat(submit(a, key.toString(), body, "https://invalid.example", a.csrf).statusCode()).isEqualTo(403);
        // Lose the first reply, then resolve the same command using its original key.
        send(a, key, body);
        assertThat(submit(a, key.toString(), body, origin(), "invalid").statusCode()).isEqualTo(403);
        assertThat(send(a, key, body).statusCode()).isEqualTo(200);
        balances(a, 9_999_999, 3_000_001);
        assertThat(call("sessions/reset", a.cookie, a.csrf, origin()).statusCode()).isEqualTo(201);
        assertThat(send(a, key, body).statusCode()).isEqualTo(401);
    }

    @Test
    void purgeRemovesThePaymentGraphForAnExpiredSession() throws Exception {
        var a = open();
        var key = UUID.randomUUID();
        assertThat(send(a,key,body(a,"100")).statusCode()).isEqualTo(201);
        UUID session = sql.queryForObject("SELECT session_id FROM transfer_claim WHERE idempotency_key=?", UUID.class,key);
        try (var admin = db.createConnection(""); var expire = admin.prepareStatement("""
                UPDATE demo_session SET created_at=now()-interval '30 minutes', expires_at=now() WHERE id=?
                """)) {
            expire.setObject(1, session);
            assertThat(expire.executeUpdate()).isOne();
        }
        sessions.cleanup();
        for (String table : List.of("transfer_claim","payment","payment_audit","outbox","journal","entry","account")) {
            assertThat(sql.queryForObject("SELECT count(*) FROM " + table + " WHERE session_id=?",
                    Integer.class, session)).as(table).isZero();
        }
    }

    @Test
    void retryAfterDiscardedResponseRecoversTheOnlyPayment() throws Exception {
        var a = open();
        var key = UUID.randomUUID();
        String command = body(a, "2000000");
        send(a, key, command); // Discard the original reply.
        var retry = send(a, key, command);
        assertThat(retry.statusCode()).isEqualTo(200);
        var recovered = json.readTree(retry.body());
        assertThat(recovered.required("state").asString()).isEqualTo("POSTED");
        var history = call("accounts/" + a.account + "/history", a.cookie, null, null);
        assertThat(history.statusCode()).isEqualTo(200);
        var items = json.readTree(history.body()).required("items");
        assertThat(items.size()).isOne();
        assertThat(items.get(0).required("id")).isEqualTo(recovered.required("id"));
        assertThat(items.get(0).required("deltaKobo").asLong()).isEqualTo(-2_000_000);
        assertThat(send(a, key, body(a, "2000001")).statusCode()).isEqualTo(409);
        balances(a, 8_000_000, 5_000_000);
    }

    @Test
    void tenRequestsResolveToOnePayment() throws Exception {
        var a = open();
        UUID key = UUID.randomUUID();
        var barrier = new CyclicBarrier(10);
        try (var workers = Executors.newFixedThreadPool(10)) {
            var replies = new ArrayList<Future<HttpResponse<String>>>();
            for (int i=0; i<10; i++) replies.add(workers.submit(() -> {
                barrier.await(10, TimeUnit.SECONDS);
                return send(a, key, body(a, "2000000"));
            }));
            int posted = 0;
            var ids = new java.util.HashSet<String>();
            for (var reply : replies) {
                var response = reply.get(30, TimeUnit.SECONDS);
                assertThat(response.statusCode()).isIn(200,201);
                if (response.statusCode()==201) posted++;
                ids.add(json.readTree(response.body()).get("id").asString());
            }
            assertThat(posted).isOne();
            assertThat(ids).hasSize(1);
        }
        balances(a, 8_000_000, 5_000_000);
        assertThat(sql.queryForObject("""
                SELECT count(*) FROM transfer_claim t JOIN payment p ON (p.session_id,p.id)=(t.session_id,t.payment_id)
                JOIN journal j ON (j.session_id,j.payment_id)=(p.session_id,p.id)
                JOIN entry e ON (j.session_id,j.id)=(e.session_id,e.journal_id)
                WHERE t.idempotency_key=?
                """,
                Integer.class, key)).isEqualTo(2);
    }

    @Test
    void creditFailureRollsBackTheWholeInstructionAndReconciliationDetectsDamage() throws Exception {
        var a = open();
        var key = UUID.randomUUID();
        try (var admin = db.createConnection(""); var statement = admin.createStatement()) {
            statement.execute("""
                    CREATE FUNCTION fail_credit() RETURNS trigger LANGUAGE plpgsql AS $$
                    BEGIN RAISE EXCEPTION 'test credit failure'; END $$;
                    CREATE TRIGGER fail_credit BEFORE INSERT ON entry FOR EACH ROW
                    WHEN (NEW.line_no=2) EXECUTE FUNCTION fail_credit()
                    """);
            try {
                assertThat(send(a, key, body(a, "2000000")).statusCode()).isEqualTo(503);
            } finally {
                statement.execute("DROP TRIGGER fail_credit ON entry; DROP FUNCTION fail_credit()");
            }
            balances(a, 10_000_000, 3_000_000);
            assertThat(sql.queryForObject("SELECT count(*) FROM transfer_claim WHERE idempotency_key=?",
                    Integer.class,key)).isZero();
            for (var table : List.of("payment","payment_audit","outbox")) {
                assertThat(sql.queryForObject("SELECT count(*) FROM " + table +
                        " WHERE session_id=(SELECT session_id FROM account WHERE id=?)", Integer.class,
                        UUID.fromString(a.account))).as(table).isZero();
            }
            assertThat(send(a,key,body(a,"2000000")).statusCode()).isEqualTo(201);
            admin.setAutoCommit(false);
            try {
                statement.execute("INSERT INTO journal(session_id,id,seed_ref) SELECT id,gen_random_uuid(),'broken' FROM demo_session LIMIT 1");
                try (var result = statement.executeQuery("SELECT count(*) FROM ledger_issue WHERE issue='JOURNAL'")) {
                    result.next();
                    assertThat(result.getInt(1)).isOne();
                }
            } finally {
                admin.rollback();
            }
            assertThat(sql.queryForObject("SELECT count(*) FROM ledger_issue", Integer.class)).isZero();
        }
    }

    @Test
    void racesTwoBeneficiariesOnIndependentConnectionsOneHundredTimes() throws Exception {
        var transaction = new TransactionTemplate(manager);
        try (var workers = Executors.newFixedThreadPool(2)) {
            for (int round=0; round<100; round++) {
                var wallet = sessions.create();
                var accounts = wallet.details().accounts();
                UUID source = accounts.getFirst().id();
                UUID other = UUID.randomUUID();
                sql.update("""
                        INSERT INTO account(session_id,id,owner_ref,kind)
                        SELECT session_id,?,'Ife','CUSTOMER' FROM account WHERE id=?
                        """, other,source);
                var barrier = new CyclicBarrier(2);
                var connections = ConcurrentHashMap.<Integer>newKeySet();
                List<Future<String>> results = new ArrayList<>();
                for (UUID target : List.of(accounts.getLast().id(),other)) {
                    results.add(workers.submit(() -> transaction.execute(tx -> {
                        connections.add(sql.queryForObject("SELECT pg_backend_pid()", Integer.class));
                        try {
                            barrier.await(10, TimeUnit.SECONDS);
                        } catch (Exception e) { throw new AssertionError(e); }
                        return transfers.send(wallet.capability(),wallet.details().csrfToken(),UUID.randomUUID(),
                                new TransferStore.Command(source,target,7_000_000),UUID.randomUUID()).payment().state();
                    })));
                }
                assertThat(List.of(results.getFirst().get(20,TimeUnit.SECONDS),
                        results.getLast().get(20,TimeUnit.SECONDS))).containsExactlyInAnyOrder("POSTED","DECLINED");
                assertThat(connections).hasSize(2);
                var after = sessions.accounts(wallet.capability());
                assertThat(after.getFirst().postedKobo()).isEqualTo(3_000_000);
                assertThat(after.stream().skip(1).mapToLong(SessionStore.Account::postedKobo).sum()).isEqualTo(10_000_000);
            }
        }
        assertThat(sql.queryForObject("SELECT count(*) FROM ledger_issue", Integer.class)).isZero();
    }
}
