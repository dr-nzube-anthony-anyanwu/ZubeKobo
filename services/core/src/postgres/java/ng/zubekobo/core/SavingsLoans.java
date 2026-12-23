package ng.zubekobo.core;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

/**
 * Savings goals and simulated loans (phase E). Java decides loan eligibility and builds the schedule with an
 * injectable clock. PostgreSQL functions lock, check balances and post each balanced movement atomically.
 */
@Service
@ConditionalOnProperty(name = "zubekobo.customers.enabled", havingValue = "true")
class SavingsLoans {
    record Goal(UUID id, String name, long targetKobo, LocalDate targetDate, long balanceKobo, int progressPercent,
                boolean reached, String status, Instant createdAt) {}
    record Goals(List<Goal> goals) {}
    record Movement(UUID id, String kind, long amountKobo, Instant at) {}
    record History(List<Movement> items) {}
    record Result(UUID id, boolean replay) {}
    record QuoteInstallment(int number, LocalDate dueDate, long amountKobo) {}
    record Quote(UUID id, long principalKobo, long feeKobo, long totalKobo, int months,
                 List<QuoteInstallment> installments, Instant expiresAt) {}
    record Installment(int number, LocalDate dueDate, long amountKobo, long paidKobo, String state) {}
    record Due(LocalDate dueDate, long amountKobo, String state) {}
    record Loan(UUID id, String status, long principalKobo, long totalKobo, long paidKobo, long outstandingKobo,
                int months, Instant acceptedAt, Instant closedAt, Due nextDue, List<Installment> installments) {}
    record Loans(Loan active, List<Loan> past) {}

    static final class Ineligible extends RuntimeException {
        final String reason;
        Ineligible(String reason) { this.reason = reason; }
    }

    private final CustomerDatabase db;
    private final Clock clock;

    SavingsLoans(CustomerDatabase db, ObjectProvider<Clock> clock) {
        this.db = db;
        this.clock = clock.getIfAvailable(Clock::systemUTC);
    }

    // ---- savings ------------------------------------------------------------------------------------

    UUID createGoal(String token, String name, long target, LocalDate date) {
        UUID id = UUID.randomUUID();
        db.sql.queryForObject("SELECT payments.create_goal(?,?,?,?,?)::text", String.class,
                SessionStore.digest(token), id, name, target, date);
        return id;
    }

    Goals goals(String token) {
        return new Goals(db.sql.query("SELECT * FROM payments.goals(?)", (row, n) -> {
            long target = row.getLong("r_target");
            long balance = row.getLong("r_balance");
            var date = row.getDate("r_date");
            int percent = (int) Math.min(100, Math.multiplyExact(balance, 100L) / target);
            return new Goal(row.getObject("r_id", UUID.class), row.getString("r_name"), target,
                    date == null ? null : date.toLocalDate(), balance, percent, balance >= target,
                    row.getString("r_status"), row.getTimestamp("r_created").toInstant());
        }, SessionStore.digest(token)));
    }

    Result moveSavings(String token, UUID goal, UUID key, long amount, boolean deposit) {
        return db.sql.queryForObject("SELECT * FROM payments.move_savings(?,?,?,?,?,?)",
                (row, n) -> new Result(row.getObject("r_movement", UUID.class), "REPLAY".equals(row.getString("r_status"))),
                SessionStore.digest(token), goal, key, amount, deposit, UUID.randomUUID());
    }

    void closeGoal(String token, UUID goal) {
        db.sql.queryForObject("SELECT payments.close_goal(?,?)::text", String.class, SessionStore.digest(token), goal);
    }

    History goalHistory(String token, UUID goal) {
        // An empty list for a foreign goal would hide nothing, but a clear 404 matches every other object.
        boolean owned = goals(token).goals().stream().anyMatch(g -> g.id().equals(goal));
        if (!owned) throw new CustomerApi.NotFound();
        return new History(db.sql.query("SELECT * FROM payments.goal_history(?,?)", (row, n) -> new Movement(
                row.getObject("r_id", UUID.class), row.getString("r_kind"), row.getLong("r_amount"),
                row.getTimestamp("r_at").toInstant()), SessionStore.digest(token), goal));
    }

    // ---- loans --------------------------------------------------------------------------------------

    Quote quote(String token, long principal, int months) {
        byte[] digest = SessionStore.digest(token);
        record Context(String tier, boolean active) {}
        var context = db.sql.queryForObject("SELECT * FROM payments.loan_context(?)",
                (row, n) -> new Context(row.getString("r_tier"), row.getBoolean("r_active")), digest);
        String reason = LoanRules.ineligible(context.tier(), context.active(), principal, months);
        if (reason != null) throw new Ineligible(reason);
        var schedule = LoanRules.schedule(principal, months, clock);
        UUID id = UUID.randomUUID();
        String dates = schedule.installments().stream().map(i -> i.dueDate().toString()).collect(Collectors.joining(","));
        String amounts = schedule.installments().stream().map(i -> Long.toString(i.amountKobo()))
                .collect(Collectors.joining(","));
        var expires = db.sql.queryForObject("SELECT payments.create_loan_quote(?,?,?,?,?,?,?)", java.sql.Timestamp.class,
                digest, id, principal, schedule.feeKobo(), months, dates, amounts);
        var installments = schedule.installments().stream()
                .map(i -> new QuoteInstallment(i.number(), i.dueDate(), i.amountKobo())).toList();
        return new Quote(id, principal, schedule.feeKobo(), schedule.totalKobo(), months, installments, expires.toInstant());
    }

    Result accept(String token, UUID quote, UUID key) {
        return db.sql.queryForObject("SELECT * FROM payments.accept_loan(?,?,?,?,?)",
                (row, n) -> new Result(row.getObject("r_loan", UUID.class), "REPLAY".equals(row.getString("r_status"))),
                SessionStore.digest(token), quote, key, UUID.randomUUID(), UUID.randomUUID());
    }

    Result repay(String token, UUID loan, UUID key, long amount) {
        return db.sql.queryForObject("SELECT * FROM payments.repay_loan(?,?,?,?,?)",
                (row, n) -> new Result(row.getObject("r_movement", UUID.class), "REPLAY".equals(row.getString("r_status"))),
                SessionStore.digest(token), loan, key, amount, UUID.randomUUID());
    }

    Loans loans(String token) {
        record Row(UUID loan, String status, long principal, long total, int months, Instant accepted, Instant closed,
                   Installment installment) {}
        var rows = db.sql.query("SELECT * FROM payments.loans(?)", (row, n) -> {
            var closed = row.getTimestamp("r_closed");
            return new Row(row.getObject("r_loan", UUID.class), row.getString("r_status"), row.getLong("r_principal"),
                    row.getLong("r_total"), row.getInt("r_months"), row.getTimestamp("r_accepted").toInstant(),
                    closed == null ? null : closed.toInstant(),
                    new Installment(row.getInt("r_number"), row.getDate("r_due").toLocalDate(), row.getLong("r_amount"),
                            row.getLong("r_paid"), row.getString("r_state")));
        }, SessionStore.digest(token));
        var grouped = new LinkedHashMap<UUID, List<Row>>();
        rows.forEach(r -> grouped.computeIfAbsent(r.loan(), k -> new ArrayList<>()).add(r));
        Loan active = null;
        var past = new ArrayList<Loan>();
        for (var group : grouped.values()) {
            var first = group.getFirst();
            var installments = group.stream().map(Row::installment).toList();
            long paid = installments.stream().mapToLong(Installment::paidKobo).sum();
            Due next = installments.stream().filter(i -> i.paidKobo() < i.amountKobo()).findFirst()
                    .map(i -> new Due(i.dueDate(), i.amountKobo() - i.paidKobo(), i.state())).orElse(null);
            var loan = new Loan(first.loan(), first.status(), first.principal(), first.total(), paid,
                    first.total() - paid, first.months(), first.accepted(), first.closed(), next, installments);
            if ("ACTIVE".equals(loan.status())) active = loan; else past.add(loan);
        }
        return new Loans(active, List.copyOf(past));
    }
}
