package ng.zubekobo.core;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** T22 rules with no database: eligibility, rounding and Lagos due dates including month ends. */
class LoanRulesTests {
    private static Clock at(String instant) { return Clock.fixed(Instant.parse(instant), ZoneOffset.UTC); }

    private static List<Long> amounts(LoanRules.Schedule s) {
        return s.installments().stream().map(LoanRules.Installment::amountKobo).toList();
    }

    private static List<LocalDate> dates(LoanRules.Schedule s) {
        return s.installments().stream().map(LoanRules.Installment::dueDate).toList();
    }

    @Test
    void thirtyThousandOverThreeMonthsIsThreeEqualInstallments() {
        var s = LoanRules.schedule(3_000_000, 3, at("2027-03-10T10:00:00Z"));
        assertThat(s.feeKobo()).isZero();
        assertThat(s.totalKobo()).isEqualTo(3_000_000);
        assertThat(amounts(s)).containsExactly(1_000_000L, 1_000_000L, 1_000_000L);
        assertThat(dates(s)).containsExactly(LocalDate.of(2027, 4, 10), LocalDate.of(2027, 5, 10), LocalDate.of(2027, 6, 10));
    }

    @Test
    void roundingRemainderGoesToTheFinalInstallment() {
        var s = LoanRules.schedule(10_000_001, 3, at("2027-03-10T10:00:00Z"));
        assertThat(amounts(s)).containsExactly(3_333_333L, 3_333_333L, 3_333_335L);
        assertThat(amounts(s).stream().mapToLong(Long::longValue).sum()).isEqualTo(10_000_001);
    }

    @Test
    void monthEndsAreClampedAndLeapYearsRespected() {
        assertThat(dates(LoanRules.schedule(600_000, 3, at("2027-01-31T09:00:00Z"))))
                .containsExactly(LocalDate.of(2027, 2, 28), LocalDate.of(2027, 3, 31), LocalDate.of(2027, 4, 30));
        assertThat(dates(LoanRules.schedule(500_000, 1, at("2028-01-31T09:00:00Z"))))
                .containsExactly(LocalDate.of(2028, 2, 29));
    }

    @Test
    void theStartDateIsTheLagosCalendarDay() {
        // 23:30 UTC on 31 December is already 00:30 on 1 January in Lagos.
        assertThat(dates(LoanRules.schedule(500_000, 1, at("2026-12-31T23:30:00Z"))))
                .containsExactly(LocalDate.of(2027, 2, 1));
        assertThat(dates(LoanRules.schedule(500_000, 1, at("2026-12-31T22:59:59Z"))))
                .containsExactly(LocalDate.of(2027, 1, 31));
    }

    @Test
    void eligibilityIsExplainedNeverSilent() {
        assertThat(LoanRules.ineligible("UNVERIFIED", false, 3_000_000, 3)).isEqualTo("TIER_REQUIRED");
        assertThat(LoanRules.ineligible("TIER_1", false, 3_000_000, 3)).isEqualTo("TIER_REQUIRED");
        assertThat(LoanRules.ineligible("TIER_2", true, 3_000_000, 3)).isEqualTo("LOAN_OUTSTANDING");
        assertThat(LoanRules.ineligible("TIER_2", false, 499_999, 3)).isEqualTo("AMOUNT_OUT_OF_RANGE");
        assertThat(LoanRules.ineligible("TIER_2", false, 10_000_001, 3)).isEqualTo("AMOUNT_OUT_OF_RANGE");
        assertThat(LoanRules.ineligible("TIER_2", false, 3_000_000, 0)).isEqualTo("TERM_OUT_OF_RANGE");
        assertThat(LoanRules.ineligible("TIER_2", false, 3_000_000, 7)).isEqualTo("TERM_OUT_OF_RANGE");
        assertThat(LoanRules.ineligible("TIER_2", false, 500_000, 1)).isNull();
        assertThat(LoanRules.ineligible("TIER_3", false, 10_000_000, 6)).isNull();
    }
}
