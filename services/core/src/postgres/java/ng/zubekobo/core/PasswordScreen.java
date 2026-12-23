package ng.zubekobo.core;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Collection;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Offline screen for new customer passwords. Runs before hashing and before any registration write.
 * Never logs or returns the candidate. Missing screening data fails closed.
 */
class PasswordScreen {
    enum Reason { TOO_SHORT, TOO_LONG, CONTAINS_NAME, COMMON, TOO_SIMPLE }

    static final class Rejected extends RuntimeException {
        private final Reason reason;

        Rejected(Reason reason) {
            super("Password rejected: " + reason);
            this.reason = reason;
        }

        Reason reason() { return reason; }
    }

    private static final String BUNDLED = "/customer/password-blocklist.txt";
    private static volatile PasswordScreen bundled;
    private final Set<String> words = new HashSet<>();

    PasswordScreen(Collection<String> blocklist) {
        for (String entry : blocklist) {
            String word = entry == null ? "" : entry.strip().toLowerCase(Locale.ROOT);
            if (!word.isEmpty()) {
                words.add(word);
                String letters = letters(word);
                if (letters.length() >= 3) words.add(letters);
            }
        }
        if (words.isEmpty()) throw new IllegalStateException("Password screening data unavailable");
    }

    static PasswordScreen fromResource(String path) {
        var stream = PasswordScreen.class.getResourceAsStream(path);
        if (stream == null) throw new IllegalStateException("Password screening data unavailable");
        try (var reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            return new PasswordScreen(reader.lines().filter(line -> !line.startsWith("#")).toList());
        } catch (IOException failure) {
            throw new IllegalStateException("Password screening data unavailable", failure);
        }
    }

    static PasswordScreen bundled() {
        var screen = bundled;
        if (screen == null) {
            synchronized (PasswordScreen.class) {
                if (bundled == null) bundled = fromResource(BUNDLED);
                screen = bundled;
            }
        }
        return screen;
    }

    // Package-private and overridable so tests can count screening calls.
    void check(String username, String display, String password) {
        if (password == null) throw new Rejected(Reason.TOO_SHORT);
        if (password.length() > 256) throw new Rejected(Reason.TOO_LONG);
        int length = password.codePointCount(0, password.length());
        if (length < 15) throw new Rejected(Reason.TOO_SHORT);
        if (length > 128) throw new Rejected(Reason.TOO_LONG);

        String lower = password.toLowerCase(Locale.ROOT);
        if (containsName(lower, username, display)) throw new Rejected(Reason.CONTAINS_NAME);
        if (common(lower)) throw new Rejected(Reason.COMMON);
        if (simple(lower)) throw new Rejected(Reason.TOO_SIMPLE);
    }

    private static boolean containsName(String lower, String username, String display) {
        if (lower.contains("zubekobo")) return true;
        if (username != null) {
            String name = username.strip().toLowerCase(Locale.ROOT);
            if (name.length() >= 3 && lower.contains(name)) return true;
        }
        if (display != null) {
            for (String word : display.toLowerCase(Locale.ROOT).split("[^\\p{L}]+")) {
                if (word.length() >= 4 && lower.contains(word)) return true;
            }
        }
        return false;
    }

    private boolean common(String lower) {
        String trimmed = lower.strip();
        if (words.contains(trimmed) || words.contains(trimmed.replaceAll("[^\\p{L}\\p{N}]", ""))) return true;
        // Blocklisted word padded with digits or symbols, or repeated, still counts as that word.
        String letters = letters(lower);
        if (letters.isEmpty()) return false;
        for (int unit = 1; unit <= letters.length(); unit++) {
            if (letters.length() % unit != 0) continue;
            String part = letters.substring(0, unit);
            if (part.repeat(letters.length() / unit).equals(letters) && words.contains(part)) return true;
        }
        return false;
    }

    private static boolean simple(String lower) {
        int[] points = lower.codePoints().filter(Character::isLetterOrDigit).toArray();
        if (lower.codePoints().distinct().count() < 5) return true;
        if (points.length >= 8 && sequence(points)) return true;
        // Short repeating unit such as "abcdefabcdefabcdef".
        int[] all = lower.codePoints().toArray();
        for (int unit = 1; unit <= 6 && unit * 2 <= all.length; unit++) {
            boolean repeats = true;
            for (int i = unit; i < all.length && repeats; i++) repeats = all[i] == all[i - unit];
            if (repeats) return true;
        }
        return false;
    }

    // Every step is +1 or every step is -1, with digits wrapping 9→0 and 0→9.
    private static boolean sequence(int[] points) {
        int direction = 0;
        for (int i = 1; i < points.length; i++) {
            int step = step(points[i - 1], points[i]);
            if (step == 0 || (direction != 0 && step != direction)) return false;
            direction = step;
        }
        return true;
    }

    private static int step(int a, int b) {
        if (Character.isDigit(a) && Character.isDigit(b)) {
            int d = Math.floorMod(b - a, 10);
            return d == 1 ? 1 : d == 9 ? -1 : 0;
        }
        return b - a == 1 ? 1 : b - a == -1 ? -1 : 0;
    }

    private static String letters(String value) {
        var out = new StringBuilder();
        value.codePoints().filter(Character::isLetter).forEach(out::appendCodePoint);
        return out.toString();
    }
}
