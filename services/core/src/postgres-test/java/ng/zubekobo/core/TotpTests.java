package ng.zubekobo.core;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** RFC 6238 SHA-1 test vectors, six-digit form, plus window and replay rules. */
class TotpTests {
    private static final byte[] RFC_SECRET = "12345678901234567890".getBytes(StandardCharsets.US_ASCII);

    @Test
    void matchesRfc6238Vectors() {
        assertThat(Totp.code(RFC_SECRET, 59L / 30)).isEqualTo("287082");
        assertThat(Totp.code(RFC_SECRET, 1111111109L / 30)).isEqualTo("081804");
        assertThat(Totp.code(RFC_SECRET, 1111111111L / 30)).isEqualTo("050471");
        assertThat(Totp.code(RFC_SECRET, 1234567890L / 30)).isEqualTo("005924");
        assertThat(Totp.code(RFC_SECRET, 2000000000L / 30)).isEqualTo("279037");
    }

    @Test
    void acceptsOneStepOfClockDriftAndReportsTheStepUsed() {
        long now = 1234567890L / 30;
        assertThat(Totp.verify(RFC_SECRET, Totp.code(RFC_SECRET, now), now, 0)).isEqualTo(now);
        assertThat(Totp.verify(RFC_SECRET, Totp.code(RFC_SECRET, now - 1), now, 0)).isEqualTo(now - 1);
        assertThat(Totp.verify(RFC_SECRET, Totp.code(RFC_SECRET, now + 1), now, 0)).isEqualTo(now + 1);
        assertThat(Totp.verify(RFC_SECRET, Totp.code(RFC_SECRET, now - 2), now, 0)).isEqualTo(-1);
        assertThat(Totp.verify(RFC_SECRET, "12345", now, 0)).isEqualTo(-1);
        assertThat(Totp.verify(RFC_SECRET, "abcdef", now, 0)).isEqualTo(-1);
    }

    @Test
    void aCodeCannotBeUsedTwice() {
        long now = 1234567890L / 30;
        String code = Totp.code(RFC_SECRET, now);
        long used = Totp.verify(RFC_SECRET, code, now, 0);
        assertThat(Totp.verify(RFC_SECRET, code, now, used)).isEqualTo(-1);
        // An older code inside the window is also refused once a newer step was used.
        assertThat(Totp.verify(RFC_SECRET, Totp.code(RFC_SECRET, now - 1), now, used)).isEqualTo(-1);
    }

    @Test
    void secretsAreRandomBase32AndRoundTrip() {
        byte[] a = Totp.newSecret();
        assertThat(a).hasSize(20);
        assertThat(Totp.newSecret()).isNotEqualTo(a);
        String text = Totp.base32(a);
        assertThat(text).matches("[A-Z2-7]{32}");
        assertThat(Totp.fromBase32(text)).isEqualTo(a);
        assertThat(Totp.uri("ZubeKobo Command", "owner", a)).startsWith("otpauth://totp/ZubeKobo%20Command:owner?secret=")
                .contains("issuer=ZubeKobo%20Command").contains("digits=6").contains("period=30");
    }
}
