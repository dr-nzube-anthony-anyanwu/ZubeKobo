package ng.zubekobo.core;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

class ProviderSignerTests {
    private final Clock clock = Clock.fixed(Instant.ofEpochMilli(1800000000000L), ZoneOffset.UTC);
    private final UUID id = UUID.randomUUID();
    private final ProviderSigner signer = new ProviderSigner(new SecureRandom().generateSeed(32), clock);

    @Test
    void retryKeepsBusinessIdentityAndRefreshesProof() {
        var first = signer.submit("ref-1", id, 100, ProviderSigner.Scenario.DELAYED_SUCCESS, "trace-1");
        var retry = signer.submit("ref-1", id, 100, ProviderSigner.Scenario.DELAYED_SUCCESS, "trace-1");
        assertThat(first.body()).isEqualTo(retry.body());
        assertThat(first.path()).isEqualTo("/internal/v1/payments/ref-1");
        assertThat(first.headers().get("X-Deadline")).isEqualTo("1800000003000");
        for (String name : new String[]{"X-Nonce", "X-Signature"}) {
            assertThat(first.headers().get(name).equals(retry.headers().get(name))).isFalse();
        }
        assertThat(first.toString()).isEqualTo("PUT /internal/v1/payments/{ref}");
        assertThat(signer.lookup("ref-1", "trace-1").body()).isEmpty();
    }

    @Test
    void rejectsUntrustedInputsBeforeSigning() {
        assertThatIllegalArgumentException().isThrownBy(() -> new ProviderSigner(new byte[32], clock));
        assertThatIllegalArgumentException().isThrownBy(() -> new ProviderSigner(new byte[31], clock));
        assertThatIllegalArgumentException().isThrownBy(() -> signer.lookup("../other", "trace"));
        assertThatIllegalArgumentException().isThrownBy(() -> signer.lookup("ref", "a\nb"));
        for (long invalid : new long[]{0, -1, 100_000_001}) {
            assertThatIllegalArgumentException().isThrownBy(() ->
                    signer.submit("ref", id, invalid, ProviderSigner.Scenario.IMMEDIATE_SUCCESS, "trace"));
        }
        assertThatIllegalArgumentException().isThrownBy(() ->
                signer.submit("ref", new UUID(0, 0), 1, ProviderSigner.Scenario.IMMEDIATE_SUCCESS, "trace"));
    }
}
