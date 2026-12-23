package ng.zubekobo.core;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** T25 rule order with no database: tier, single limit, daily limit, then funds. */
class TransferLimitsTests {
    private static final TransferLimits.Policy UNVERIFIED = new TransferLimits.Policy("UNVERIFIED", 1, 0, 0);
    private static final TransferLimits.Policy TIER_1 = new TransferLimits.Policy("TIER_1", 1, 2_500_000, 5_000_000);

    @Test
    void unverifiedCustomersCannotSendAnything() {
        assertThat(TransferLimits.decline(UNVERIFIED, 0, 10_000_000, 1)).isEqualTo("LIMIT_UNVERIFIED");
    }

    @Test
    void singleLimitIsInclusiveToTheKobo() {
        assertThat(TransferLimits.decline(TIER_1, 0, 10_000_000, 2_500_000)).isNull();
        assertThat(TransferLimits.decline(TIER_1, 0, 10_000_000, 2_500_001)).isEqualTo("LIMIT_SINGLE");
    }

    @Test
    void dailyLimitCountsWhatWasAlreadySentToday() {
        assertThat(TransferLimits.decline(TIER_1, 4_500_000, 10_000_000, 500_000)).isNull();
        assertThat(TransferLimits.decline(TIER_1, 4_500_000, 10_000_000, 500_001)).isEqualTo("LIMIT_DAILY");
        assertThat(TransferLimits.decline(TIER_1, 5_000_000, 10_000_000, 1)).isEqualTo("LIMIT_DAILY");
    }

    @Test
    void fundsAreCheckedAfterLimitsSoTheBindingReasonIsShown() {
        assertThat(TransferLimits.decline(TIER_1, 0, 1_000_000, 1_000_001)).isEqualTo("INSUFFICIENT_FUNDS");
        // Over both the single limit and the balance: the limit is the reason a customer can act on.
        assertThat(TransferLimits.decline(TIER_1, 0, 1_000_000, 3_000_000)).isEqualTo("LIMIT_SINGLE");
    }

    @Test
    void remainingNeverGoesNegative() {
        assertThat(TransferLimits.remaining(TIER_1, 0, 0)).isEqualTo(5_000_000);
        assertThat(TransferLimits.remaining(TIER_1, 4_000_000, 500_000)).isEqualTo(500_000);
        assertThat(TransferLimits.remaining(TIER_1, 6_000_000, 0)).isZero();
    }

    @Test
    void rejectsImpossibleInputs() {
        assertThatThrownBy(() -> TransferLimits.decline(TIER_1, 0, 1, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> TransferLimits.decline(TIER_1, -1, 1, 1)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new TransferLimits.Policy("TIER_1", 1, 2, 1)).isInstanceOf(IllegalArgumentException.class);
    }
}
