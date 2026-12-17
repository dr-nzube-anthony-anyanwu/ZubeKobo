package ng.zubekobo.lab;

import java.math.BigDecimal;

/** Only the UI boundary accepts naira. Journal entries are signed whole kobo. */
public record Money(long kobo) {
    public Money {
        if (kobo < 1 || kobo > 100_000_000L) throw new IllegalArgumentException("AMOUNT_RANGE");
    }

    public static Money fromNaira(String input) {
        if (input == null || !input.matches("[0-9]{1,7}([.][0-9]{1,2})?"))
            throw new IllegalArgumentException("INVALID_AMOUNT");
        return new Money(new BigDecimal(input).movePointRight(2).longValueExact());
    }
}
