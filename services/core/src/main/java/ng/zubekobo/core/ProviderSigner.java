package ng.zubekobo.core;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** Builds a signed simulator request without choosing a host or opening a connection. */
final class ProviderSigner {
    enum Scenario { IMMEDIATE_SUCCESS, IMMEDIATE_FAILURE, DELAYED_SUCCESS, DELAYED_FAILURE }

    record Request(String method, String path, String body, Map<String, String> headers) {
        Request {
            headers = Map.copyOf(headers);
        }

        @Override public String toString() {
            return method + " /internal/v1/payments/{ref}";
        }
    }

    private static final Pattern IDENTIFIER = Pattern.compile("[a-zA-Z0-9_-]{1,64}");
    private static final HexFormat HEX = HexFormat.of();
    private final SecureRandom random = new SecureRandom();
    private final SecretKeySpec key;
    private final Clock clock;

    ProviderSigner(byte[] secret, Clock clock) {
        if (secret == null || secret.length != 32 || Arrays.equals(secret, new byte[32])) {
            throw new IllegalArgumentException("Invalid provider signing key");
        }
        this.key = new SecretKeySpec(secret, "HmacSHA256");
        this.clock = Objects.requireNonNull(clock);
    }

    Request lookup(String ref, String trace) {
        return sign("GET", ref, "", trace);
    }

    Request submit(String ref, UUID paymentId, long amountKobo, Scenario scenario, String trace) {
        if (paymentId == null || paymentId.equals(new UUID(0, 0)) || scenario == null
                || amountKobo < 1 || amountKobo > 100_000_000) {
            throw new IllegalArgumentException("Invalid provider payment");
        }
        // Only a UUID, integer and closed enum enter this fixed JSON shape.
        String body = "{\"paymentId\":\"" + paymentId + "\",\"amountKobo\":" + amountKobo
                + ",\"currency\":\"NGN\",\"scenario\":\"" + scenario.name() + "\"}";
        return sign("PUT", ref, body, trace);
    }

    private Request sign(String method, String ref, String body, String trace) {
        if (ref == null || trace == null || !IDENTIFIER.matcher(ref).matches()
                || !IDENTIFIER.matcher(trace).matches()) {
            throw new IllegalArgumentException("Invalid provider identifier");
        }
        String path = "/internal/v1/payments/" + ref;
        byte[] nonce = new byte[16];
        random.nextBytes(nonce);
        long now = clock.millis();
        if (now < 1_000_000_000_000L || now > 9_999_999_996_999L) {
            throw new IllegalStateException("Invalid provider clock");
        }
        var headers = new HashMap<String, String>();
        headers.put("X-Timestamp", Long.toString(now));
        headers.put("X-Deadline", Long.toString(now + 3000));
        headers.put("X-Nonce", HEX.formatHex(nonce));
        headers.put("X-Trace-Id", trace);
        if (method.equals("PUT")) {
            headers.put("Content-Type", "application/json");
        }
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(body.getBytes(StandardCharsets.UTF_8));
            String canonical = String.join("\n", "pay-v1", method, path, headers.get("X-Timestamp"),
                    headers.get("X-Deadline"), headers.get("X-Nonce"), trace, HEX.formatHex(digest));
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(key);
            headers.put("X-Signature", HEX.formatHex(mac.doFinal(canonical.getBytes(StandardCharsets.US_ASCII))));
            return new Request(method, path, body, headers);
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException("Provider signing unavailable", ex);
        }
    }
}
