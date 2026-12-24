package ng.zubekobo.core;

import java.net.http.HttpResponse;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** Phase E: savings goals (T20) and simulated loans (T22) on the registered ledger. */
class SavingsLoansHttpTests extends CustomerHttpTest {

    Session tier(String username, String tier) throws Exception {
        var s = customer(username, username.toUpperCase());
        if (!"UNVERIFIED".equals(tier)) {
            admin("UPDATE verify.customer_tier SET tier='" + tier + "' WHERE customer_id=(SELECT customer_id FROM "
                    + "identity.customer_profile WHERE username='" + username + "')");
        }
        return s;
    }

    String goal(Session s, String name, long target) throws Exception {
        var r = post("/api/v1/customer/savings", s, "{\"name\":\"" + name + "\",\"targetKobo\":" + target + "}", null);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        return read(r).get("id").asString();
    }

    HttpResponse<String> move(Session s, String goal, String kind, long kobo, UUID key) throws Exception {
        return post("/api/v1/customer/savings/" + goal + "/" + kind, s, "{\"amountKobo\":" + kobo + "}", key.toString());
    }

    JsonNode goalView(Session s, String id) throws Exception {
        for (var g : read(get("/api/v1/customer/savings", s.cookie())).get("goals")) {
            if (g.get("id").asString().equals(id)) return g;
        }
        throw new AssertionError("goal not listed");
    }

    long available(Session s) throws Exception { return me(s).get("wallet").get("availableKobo").asLong(); }

    HttpResponse<String> quote(Session s, long principal, int months) throws Exception {
        return post("/api/v1/customer/loan-quotes", s, "{\"principalKobo\":" + principal + ",\"months\":" + months + "}", null);
    }

    HttpResponse<String> accept(Session s, String quote, UUID key) throws Exception {
        return post("/api/v1/customer/loan-quotes/" + quote + "/accept", s, null, key.toString());
    }

    HttpResponse<String> repay(Session s, String loan, long kobo, UUID key) throws Exception {
        return post("/api/v1/customer/loans/" + loan + "/repayments", s, "{\"amountKobo\":" + kobo + "}", key.toString());
    }

    JsonNode active(Session s) throws Exception { return read(get("/api/v1/customer/loans", s.cookie())).get("active"); }

    static String code(HttpResponse<String> r, CustomerHttpTest t) { return t.read(r).get("code").asString(); }

    // ---- savings (T20) -------------------------------------------------------------------------

    @Test
    void saveWithdrawReplayAndCloseOnlyWhenEmpty() throws Exception {
        var ada = tier("e_ada", "TIER_1");
        String id = goal(ada, "New phone", 10_000_000);

        var key = UUID.randomUUID();
        assertThat(move(ada, id, "deposits", 2_000_000, key).statusCode()).isEqualTo(201);
        assertThat(available(ada)).isEqualTo(8_000_000);
        var view = goalView(ada, id);
        assertThat(view.get("balanceKobo").asLong()).isEqualTo(2_000_000);
        assertThat(view.get("progressPercent").asInt()).isEqualTo(20);
        // A replay moves nothing. The same key with another amount conflicts.
        assertThat(move(ada, id, "deposits", 2_000_000, key).statusCode()).isEqualTo(200);
        assertThat(move(ada, id, "deposits", 3_000_000, key).statusCode()).isEqualTo(409);
        assertThat(available(ada)).isEqualTo(8_000_000);

        assertThat(move(ada, id, "withdrawals", 500_000, UUID.randomUUID()).statusCode()).isEqualTo(201);
        assertThat(available(ada)).isEqualTo(8_500_000);
        assertThat(goalView(ada, id).get("balanceKobo").asLong()).isEqualTo(1_500_000);
        // Saving is not spending: the Verify daily allowance is untouched.
        assertThat(read(get("/api/v1/customer/limits", ada.cookie())).get("postedTodayKobo").asLong()).isZero();

        var over = move(ada, id, "withdrawals", 1_500_001, UUID.randomUUID());
        assertThat(over.statusCode()).isEqualTo(422);
        assertThat(code(over, this)).isEqualTo("INSUFFICIENT_FUNDS");
        assertThat(code(move(ada, id, "deposits", 8_500_001, UUID.randomUUID()), this)).isEqualTo("INSUFFICIENT_FUNDS");
        var notEmpty = post("/api/v1/customer/savings/" + id + "/close", ada, null, null);
        assertThat(notEmpty.statusCode()).isEqualTo(422);
        assertThat(code(notEmpty, this)).isEqualTo("GOAL_NOT_EMPTY");

        assertThat(move(ada, id, "withdrawals", 1_500_000, UUID.randomUUID()).statusCode()).isEqualTo(201);
        assertThat(post("/api/v1/customer/savings/" + id + "/close", ada, null, null).statusCode()).isEqualTo(200);
        assertThat(goalView(ada, id).get("status").asString()).isEqualTo("CLOSED");
        assertThat(code(move(ada, id, "deposits", 100, UUID.randomUUID()), this)).isEqualTo("NOT_AVAILABLE");
        assertThat(available(ada)).isEqualTo(10_000_000);
        var history = read(get("/api/v1/customer/savings/" + id + "/history", ada.cookie())).get("items");
        assertThat(history.size()).isEqualTo(3);

        var ben = customer("e_ben", "Ben E");
        assertThat(get("/api/v1/customer/savings/" + id + "/history", ben.cookie()).statusCode()).isEqualTo(404);
        assertThat(move(ben, id, "deposits", 100, UUID.randomUUID()).statusCode()).isEqualTo(404);
        assertThat(post("/api/v1/customer/savings", ada, "{\"name\":\"   \",\"targetKobo\":100}", null).statusCode())
                .isEqualTo(422);
        assertThat(adminLong("SELECT count(*) FROM payments.ledger_issue")).isZero();
    }

    @Test
    void aDepositRacingATransferNeverSpendsTheSameKoboTwice() throws Exception {
        var chi = tier("e_chi", "TIER_1");
        var dayo = customer("e_dayo", "Dayo E");
        String id = goal(chi, "Rent", 10_000_000);
        var phone = signIn("e_chi", passwords.get("e_chi"));
        for (int round = 0; round < 2; round++) {
            // Leave exactly ₦100 available, then race a ₦100 deposit against a ₦100 transfer.
            long spare = available(chi) - 10_000;
            assertThat(move(chi, id, "deposits", spare, UUID.randomUUID()).statusCode()).isEqualTo(201);
            var t = post("/api/v1/customer/transfer-intents", phone, "{\"recipientReference\":\"" + reference(dayo)
                    + "\",\"amountKobo\":10000}", null);
            String intent = read(t).get("intentId").asString();
            var gate = new CyclicBarrier(2);
            try (var pool = Executors.newFixedThreadPool(2)) {
                var a = pool.submit(() -> { gate.await(10, TimeUnit.SECONDS); return move(chi, id, "deposits", 10_000, UUID.randomUUID()); });
                var b = pool.submit(() -> { gate.await(10, TimeUnit.SECONDS);
                    return post("/api/v1/customer/transfer-intents/" + intent + "/confirm", phone, null, UUID.randomUUID().toString()); });
                int x = a.get(30, TimeUnit.SECONDS).statusCode();
                int y = b.get(30, TimeUnit.SECONDS).statusCode();
                assertThat(x == 201 ^ y == 201).as("exactly one succeeds: deposit " + x + ", transfer " + y).isTrue();
            }
            assertThat(available(chi)).isZero();
            assertThat(move(chi, id, "withdrawals", goalView(chi, id).get("balanceKobo").asLong(), UUID.randomUUID())
                    .statusCode()).isEqualTo(201);
        }
        assertThat(adminLong("SELECT count(*) FROM payments.ledger_issue")).isZero();
    }

    // ---- loans (T22) ---------------------------------------------------------------------------

    @Test
    void thirtyThousandInThreeInstallmentsRepaidOldestFirstAndClosedAtZero() throws Exception {
        var basic = tier("e_basic", "TIER_1");
        var refused = quote(basic, 3_000_000, 3);
        assertThat(refused.statusCode()).isEqualTo(422);
        assertThat(read(refused).get("reason").asString()).isEqualTo("TIER_REQUIRED");

        var femi = tier("e_femi", "TIER_2");
        assertThat(read(quote(femi, 499_999, 3)).get("reason").asString()).isEqualTo("AMOUNT_OUT_OF_RANGE");
        var q = quote(femi, 3_000_000, 3);
        assertThat(q.statusCode()).as(q.body()).isEqualTo(201);
        var quoted = read(q);
        assertThat(quoted.get("feeKobo").asLong()).isZero();
        assertThat(quoted.get("totalKobo").asLong()).isEqualTo(3_000_000);
        assertThat(quoted.get("installments").size()).isEqualTo(3);
        for (var i : quoted.get("installments")) assertThat(i.get("amountKobo").asLong()).isEqualTo(1_000_000);
        String quoteId = quoted.get("id").asString();

        // Two acceptances race on separate devices: exactly one loan and one disbursement.
        var phone = signIn("e_femi", passwords.get("e_femi"));
        var gate = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var a = pool.submit(() -> { gate.await(10, TimeUnit.SECONDS); return accept(femi, quoteId, UUID.randomUUID()); });
            var b = pool.submit(() -> { gate.await(10, TimeUnit.SECONDS); return accept(phone, quoteId, UUID.randomUUID()); });
            int x = a.get(30, TimeUnit.SECONDS).statusCode();
            int y = b.get(30, TimeUnit.SECONDS).statusCode();
            assertThat(x == 201 ^ y == 201).as("one acceptance: " + x + " " + y).isTrue();
            assertThat(Math.max(x == 201 ? 0 : x, y == 201 ? 0 : y)).isEqualTo(409);
        }
        assertThat(available(femi)).isEqualTo(13_000_000);
        var loan = active(femi);
        String loanId = loan.get("id").asString();
        assertThat(loan.get("outstandingKobo").asLong()).isEqualTo(3_000_000);
        assertThat(loan.get("nextDue").get("amountKobo").asLong()).isEqualTo(1_000_000);

        // Only one outstanding loan.
        assertThat(read(quote(femi, 1_000_000, 1)).get("reason").asString()).isEqualTo("LOAN_OUTSTANDING");

        // Pay ₦10,000 and replay it: ₦20,000 still owed.
        var key = UUID.randomUUID();
        assertThat(repay(femi, loanId, 1_000_000, key).statusCode()).isEqualTo(201);
        assertThat(repay(femi, loanId, 1_000_000, key).statusCode()).isEqualTo(200);
        loan = active(femi);
        assertThat(loan.get("outstandingKobo").asLong()).isEqualTo(2_000_000);
        assertThat(loan.get("installments").get(0).get("state").asString()).isEqualTo("PAID");

        // Partial payment goes to the oldest unpaid installment.
        assertThat(repay(femi, loanId, 500_000, UUID.randomUUID()).statusCode()).isEqualTo(201);
        loan = active(femi);
        assertThat(loan.get("installments").get(1).get("paidKobo").asLong()).isEqualTo(500_000);
        assertThat(loan.get("installments").get(2).get("paidKobo").asLong()).isZero();
        assertThat(loan.get("nextDue").get("amountKobo").asLong()).isEqualTo(500_000);

        // Overdue in the Lagos calendar once a due date has passed unpaid.
        admin("UPDATE payments.loan_installment SET due_date=(clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date - 1 "
                + "WHERE loan_id='" + loanId + "' AND number=2");
        assertThat(active(femi).get("installments").get(1).get("state").asString()).isEqualTo("OVERDUE");

        // Overpayment and missing funds are refused. Money set aside in savings is not available.
        var over = repay(femi, loanId, 1_500_001, UUID.randomUUID());
        assertThat(code(over, this)).isEqualTo("OVERPAYMENT");
        String pot = goal(femi, "Buffer", 100_000_000);
        assertThat(move(femi, pot, "deposits", available(femi) - 100_000, UUID.randomUUID()).statusCode()).isEqualTo(201);
        assertThat(code(repay(femi, loanId, 1_500_000, UUID.randomUUID()), this)).isEqualTo("INSUFFICIENT_FUNDS");
        assertThat(move(femi, pot, "withdrawals", goalView(femi, pot).get("balanceKobo").asLong(), UUID.randomUUID())
                .statusCode()).isEqualTo(201);

        // Early payment of everything left closes the loan at zero.
        assertThat(repay(femi, loanId, 1_500_000, UUID.randomUUID()).statusCode()).isEqualTo(201);
        var loans = read(get("/api/v1/customer/loans", femi.cookie()));
        assertThat(loans.get("active").isNull()).isTrue();
        assertThat(loans.get("past").get(0).get("status").asString()).isEqualTo("CLOSED");
        assertThat(loans.get("past").get(0).get("outstandingKobo").asLong()).isZero();
        assertThat(code(repay(femi, loanId, 100, UUID.randomUUID()), this)).isEqualTo("NOT_AVAILABLE");
        assertThat(available(femi)).isEqualTo(10_000_000);

        // Nobody else can see or repay this loan. Repayments do not use the daily payment allowance.
        assertThat(repay(basic, loanId, 100, UUID.randomUUID()).statusCode()).isEqualTo(404);
        assertThat(read(get("/api/v1/customer/limits", femi.cookie())).get("postedTodayKobo").asLong()).isZero();
        assertThat(adminLong("SELECT count(*) FROM payments.ledger_issue")).isZero();
        // Money is conserved: every account in the ledger, including the lender, sums to the opening grants.
        assertThat(adminLong("SELECT sum(payments.posted_balance(ledger_id,id)) FROM finance.account WHERE kind<>'OPENING'"))
                .isEqualTo(adminLong("SELECT -sum(delta_kobo) FROM finance.opening_entry WHERE delta_kobo<0"));
    }

    @Test
    void customersCannotWriteLoanOrSavingsTablesDirectly() throws Exception {
        customer("e_gbenga", "Gbenga E");
        try (var c = DriverManager.getConnection(db.getJdbcUrl(), db.getUsername(), db.getPassword());
             var sql = c.createStatement()) {
            sql.execute("SET ROLE zk_customer_approved");
            for (String forbidden : new String[]{"UPDATE payments.loan_installment SET paid_kobo=amount_kobo",
                    "UPDATE payments.loan SET status='CLOSED'", "INSERT INTO finance.account(ledger_id,kind) "
                    + "SELECT id,'LENDER' FROM finance.ledger", "DELETE FROM payments.movement_entry",
                    "SELECT * FROM payments.savings_goal"}) {
                assertThat(assertThrows(SQLException.class, () -> sql.execute(forbidden)).getSQLState())
                        .as(forbidden).isEqualTo("42501");
            }
        }
    }
}
