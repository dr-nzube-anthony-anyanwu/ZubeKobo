package ng.zubekobo.core;

import java.util.UUID;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class CustomerPasswordTests {
    @Test
    void independentSaltsAndExactVerification() {
        var password = " " + UUID.randomUUID() + " ";
        var first = CustomerPassword.hash(password);
        var second = CustomerPassword.hash(password);
        // Compare booleans only, so neither raw nor encoded values enter failure reports.
        assertThat(first.encoded().equals(second.encoded())).isFalse();
        assertThat(first.encoded().contains(password)).isFalse();
        assertThat(first.encoded().startsWith("$argon2id$v=19$m=19456,t=2,p=1$")).isTrue();
        assertThat(first.toString().contains(first.encoded())).isFalse();
        assertThat(first.matches(password)).isTrue();
        assertThat(second.matches(password)).isTrue();
        assertThat(first.matches(password.strip())).isFalse();
        assertThat(first.matches(password + "x")).isFalse();
        assertThat(first.matches(null)).isFalse();
        assertThrows(IllegalArgumentException.class, () -> CustomerPassword.hash("a".repeat(14)));
        assertThrows(IllegalArgumentException.class, () -> CustomerPassword.hash("a".repeat(129)));
        assertThrows(IllegalArgumentException.class, () -> CustomerPassword.hash("a".repeat(18) + '\ud800'));
        assertThrows(IllegalArgumentException.class, () -> CustomerPassword.restore(password));
    }
}
