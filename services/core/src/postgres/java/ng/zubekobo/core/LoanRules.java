package ng.zubekobo.core;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;

/**
 * Fictional loan rules, decided in Java. Fee-free in this simulation. No credit bureau, no AI approval.
 * Due dates use the Africa/Lagos calendar from an injectable clock, so month ends and midnight are testable.
 */
final class LoanRules {
    static final long MIN_PRINCIPAL_KOBO = 500_000;      // ₦5,000
    static final long MAX_PRINCIPAL_KOBO = 10_000_000;   // ₦100,000
    static final int MAX_MONTHS = 6;
    static final ZoneId LAGOS = ZoneId.of("Africa/Lagos");

    record Installment(int number, LocalDate dueDate, long amountKobo) {}
    record Schedule(long principalKobo, long feeKobo, long totalKobo, List<Installment> installments) {}

    private LoanRules() {}

    /** Returns null when eligible, otherwise a reason the customer can read and act on. */
    static String ineligible(String tier, boolean hasActiveLoan, long principalKobo, int months) {
        if (!"TIER_2".equals(tier) && !"TIER_3".equals(tier)) return "TIER_REQUIRED";
        if (hasActiveLoan) return "LOAN_OUTSTANDING";
        if (principalKobo < MIN_PRINCIPAL_KOBO || principalKobo > MAX_PRINCIPAL_KOBO) return "AMOUNT_OUT_OF_RANGE";
        if (months < 1 || months > MAX_MONTHS) return "TERM_OUT_OF_RANGE";
        return null;
    }

    /**
     * Equal installments in whole kobo with the rounding remainder in the last one. Due on the same day of
     * each following month in Lagos, clamped to the month end (31 January is followed by 28 or 29 February).
     */
    static Schedule schedule(long principalKobo, int months, Clock clock) {
        if (principalKobo < 1 || months < 1) throw new IllegalArgumentException("Invalid loan terms");
        long fee = 0;
        long total = Math.addExact(principalKobo, fee);
        long each = total / months;
        LocalDate start = LocalDate.now(clock.withZone(LAGOS));
        var installments = new ArrayList<Installment>();
        for (int n = 1; n <= months; n++) {
            long amount = n < months ? each : total - each * (months - 1);
            // From the start date each time, never chained, so 31 Jan -> 28 Feb -> 31 Mar.
            installments.add(new Installment(n, start.plusMonths(n), amount));
        }
        return new Schedule(principalKobo, fee, total, List.copyOf(installments));
    }
}
