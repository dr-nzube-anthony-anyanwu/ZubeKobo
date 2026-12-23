package ng.zubekobo.core;

/**
 * The Verify limit rule, decided in Java. Inputs come from PostgreSQL after the payment locks, so
 * "used today" and "available" already include every committed payment from other tabs and devices.
 * Order matters: the first reason that applies is the one the customer sees.
 */
final class TransferLimits {
    record Policy(String tier, int version, long perPaymentKobo, long dailyKobo) {
        Policy {
            if (perPaymentKobo < 0 || dailyKobo < perPaymentKobo) throw new IllegalArgumentException("Invalid policy");
        }
    }

    private TransferLimits() {}

    /** Returns null when the payment may post, otherwise the decline reason stored with the decision. */
    static String decline(Policy policy, long usedTodayKobo, long availableKobo, long amountKobo) {
        if (amountKobo < 1 || usedTodayKobo < 0) throw new IllegalArgumentException("Invalid amounts");
        if (policy.perPaymentKobo() == 0) return "LIMIT_UNVERIFIED";
        if (amountKobo > policy.perPaymentKobo()) return "LIMIT_SINGLE";
        // addExact throws instead of silently wrapping around on overflow.
        if (Math.addExact(usedTodayKobo, amountKobo) > policy.dailyKobo()) return "LIMIT_DAILY";
        if (Math.subtractExact(availableKobo, amountKobo) < 0) return "INSUFFICIENT_FUNDS";
        return null;
    }

    static long remaining(Policy policy, long usedTodayKobo, long activeHoldsKobo) {
        return Math.max(0, policy.dailyKobo() - Math.addExact(usedTodayKobo, activeHoldsKobo));
    }
}
