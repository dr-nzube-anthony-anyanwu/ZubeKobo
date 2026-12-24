package ng.zubekobo.core;

import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.function.LongSupplier;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/** Internal single-process customer guard. No HTTP routes or authenticated session privileges. */
final class CustomerPreAuth {
    record Context(String binding, String proof) {
        @Override public String toString() { return "Customer pre-authentication [redacted]"; }
    }

    static final class Forbidden extends RuntimeException {}

    private static final long TTL = Duration.ofMinutes(5).toNanos();
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9_-]{43}");
    static final String SECURE_COOKIE = "__Host-zk-preauth";
    static final String LOOPBACK_COOKIE = "zk-preauth";
    private final String origin;  // null in loopback mode: the origin follows the local port
    private final LongSupplier nanos;
    private final int capacity;
    private final LinkedHashMap<String, Long> issued = new LinkedHashMap<>();

    CustomerPreAuth(String origin) {
        this(origin, System::nanoTime, 4096);
    }

    CustomerPreAuth(String origin, LongSupplier nanos, int capacity) {
        var uri = URI.create(origin);
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null
                || !origin.equals("https://" + uri.getHost() + (uri.getPort() < 0 ? "" : ":" + uri.getPort()))
                || uri.getPort() == 0 || uri.getPort() > 65535 || capacity < 1) {
            throw new IllegalArgumentException("Expected a customer HTTPS origin and positive capacity");
        }
        this.origin = origin;
        this.nanos = nanos;
        this.capacity = capacity;
    }

    private CustomerPreAuth(LongSupplier nanos, int capacity) {
        if (capacity < 1) throw new IllegalArgumentException("Expected positive capacity");
        this.origin = null;
        this.nanos = nanos;
        this.capacity = capacity;
    }

    /**
     * Local development only: plain HTTP is accepted solely from http://127.0.0.1 on the port that
     * received the request, and only when that request arrived on the loopback interface.
     */
    static CustomerPreAuth loopback() {
        return loopback(System::nanoTime, 4096);
    }

    static CustomerPreAuth loopback(LongSupplier nanos, int capacity) {
        return new CustomerPreAuth(nanos, capacity);
    }

    boolean isLoopback() { return origin == null; }

    String cookieName() { return isLoopback() ? LOOPBACK_COOKIE : SECURE_COOKIE; }

    // Loopback mode follows the name the browser used for this machine: 127.0.0.1, or localhost, which
    // passkeys need (WebAuthn does not accept an IP address as the relying party). Nothing else.
    String expectedOrigin(HttpServletRequest request) {
        if (!isLoopback()) return origin;
        String local = "localhost:" + request.getLocalPort();
        return local.equals(request.getHeader("Host")) ? "http://" + local : "http://127.0.0.1:" + request.getLocalPort();
    }

    synchronized Context issue() {
        long now = nanos.getAsLong();
        while (!issued.isEmpty() && now - issued.firstEntry().getValue() >= TTL) {
            issued.pollFirstEntry();
        }
        if (issued.size() >= capacity) throw new IllegalStateException("Pre-authentication capacity reached");
        var context = new Context(randomToken(), randomToken());
        issued.put(key(context.binding(), context.proof()), now);
        return context;
    }

    <T> T checkThen(HttpServletRequest request, Supplier<T> processCredentials) {
        String path = request.getRequestURI();
        boolean transport = isLoopback()
                ? "127.0.0.1".equals(request.getLocalAddr()) && "127.0.0.1".equals(request.getRemoteAddr())
                : request.isSecure();
        if (!transport || !"POST".equals(request.getMethod())
                || !("/api/v1/customer/login".equals(path) || "/api/v1/customer/registrations".equals(path))
                || !expectedOrigin(request).equals(singleHeader(request, "Origin"))) throw new Forbidden();

        String proof = singleHeader(request, "X-CSRF-Token");
        String binding = null;
        String name = cookieName();
        var cookies = request.getCookies();
        if (cookies != null) {
            for (var cookie : cookies) {
                if (!name.equals(cookie.getName())) continue;
                if (binding != null) throw new Forbidden();
                binding = cookie.getValue();
                if (binding == null) throw new Forbidden();
            }
        }
        if (binding == null || !TOKEN.matcher(binding).matches() || !TOKEN.matcher(proof).matches()) {
            throw new Forbidden();
        }
        consume(key(binding, proof));
        // Never hold the challenge lock while hashing a password or accessing PostgreSQL.
        return processCredentials.get();
    }

    private synchronized void consume(String key) {
        Long start = issued.remove(key);
        if (start == null || nanos.getAsLong() - start >= TTL) throw new Forbidden();
    }

    private static String singleHeader(HttpServletRequest request, String name) {
        var values = request.getHeaders(name);
        if (values == null || !values.hasMoreElements()) throw new Forbidden();
        String value = values.nextElement();
        if (value == null || values.hasMoreElements()) throw new Forbidden();
        return value;
    }

    private static String randomToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String key(String binding, String proof) {
        return HexFormat.of().formatHex(SessionStore.digest("customer-preauth:" + binding + ":" + proof));
    }
}
