package ng.zubekobo.core;

import java.util.List;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PasswordScreenTests {
    // Synthetic fixture words only. No real breach data.
    private final PasswordScreen screen = new PasswordScreen(List.of("bluekite", "orangemango", "qwertyuiop"));

    private PasswordScreen.Reason reason(String username, String display, String password) {
        try {
            screen.check(username, display, password);
            return null;
        } catch (PasswordScreen.Rejected rejected) {
            return rejected.reason();
        }
    }

    @Test
    void acceptsLongUnrelatedPassphrases() {
        assertThat(reason("ada_01", "Ada Obi", "river lantern copper 42 ferns")).isNull();
        assertThat(reason("ada_01", "Ada Obi", "7f3c9a1e-2b4d-4e8f-9a6b-5c3d2e1f0a9b")).isNull();
    }

    @Test
    void rejectsLengthOutsideTheCredentialPolicy() {
        assertThat(reason("ada_01", "Ada Obi", "short pass 1")).isEqualTo(PasswordScreen.Reason.TOO_SHORT);
        assertThat(reason("ada_01", "Ada Obi", "x".repeat(60) + "y".repeat(69)))
                .isEqualTo(PasswordScreen.Reason.TOO_LONG);
        assertThat(reason("ada_01", "Ada Obi", null)).isEqualTo(PasswordScreen.Reason.TOO_SHORT);
    }

    @Test
    void rejectsBlocklistedWordsWithPaddingRepetitionAndCase() {
        for (String weak : new String[]{"BlueKiteBlueKite", "bluekite12345678", "Blue-Kite-2026-!!",
                "orangemango orangemango", "QWERTYUIOP123456", "  bluekite  bluekite  "}) {
            assertThat(reason("ada_01", "Ada Obi", weak)).as(weak).isEqualTo(PasswordScreen.Reason.COMMON);
        }
    }

    @Test
    void rejectsPasswordsBuiltFromTheAccountOrProduct() {
        assertThat(reason("ada_01", "Ada Obi", "my ada_01 password!")).isEqualTo(PasswordScreen.Reason.CONTAINS_NAME);
        assertThat(reason("ADA_01", "Ada Obi", "xx-Ada_01-yy-zz-ww")).isEqualTo(PasswordScreen.Reason.CONTAINS_NAME);
        assertThat(reason("kite_7", "Chiamaka Eze", "chiamaka is my name 9")).isEqualTo(PasswordScreen.Reason.CONTAINS_NAME);
        assertThat(reason("kite_7", "Ada", "ZubeKobo savings 2026!")).isEqualTo(PasswordScreen.Reason.CONTAINS_NAME);
    }

    @Test
    void rejectsLowVarietyAndSequences() {
        for (String weak : new String[]{"aaaaaaaaaaaaaaaa", "abababababababab", "1234567890123456",
                "98765432109876543", "abcdefghijklmnopq", "1212121212121212"}) {
            assertThat(reason("ada_01", "Ada Obi", weak)).as(weak).isEqualTo(PasswordScreen.Reason.TOO_SIMPLE);
        }
    }

    @Test
    void exactPasswordIsNeverTrimmedOrLogged() {
        var rejected = new PasswordScreen.Rejected(PasswordScreen.Reason.COMMON);
        assertThat(rejected.getMessage()).doesNotContain("bluekite");
        // Leading and trailing spaces count toward length, exactly as the hash will see them.
        assertThat(reason("ada_01", "Ada Obi", "   river lantern   ")).isNull();
    }

    @Test
    void unavailableScreeningDataFailsClosed() {
        assertThatThrownBy(() -> new PasswordScreen(List.of())).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> PasswordScreen.fromResource("/customer/missing-blocklist.txt"))
                .isInstanceOf(IllegalStateException.class);
        assertThat(PasswordScreen.bundled()).isNotNull();
    }
}
