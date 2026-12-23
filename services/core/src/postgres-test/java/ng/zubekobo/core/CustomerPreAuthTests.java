package ng.zubekobo.core;

import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CustomerPreAuthTests {
    private static final String ORIGIN = "https://customer.example";
    private static final String LOGIN = "/api/v1/customer/login";
    private static final String SIGNUP = "/api/v1/customer/registrations";
    private static final String HEADER = "X-CSRF-Token";
    private static final String COOKIE = "__Host-zk-preauth";
    private final AtomicLong elapsed = new AtomicLong();
    private final CustomerPreAuth gate = new CustomerPreAuth(ORIGIN, elapsed::get, 2);
    private final AtomicInteger credentials = new AtomicInteger();

    private MockHttpServletRequest request(String path, String origin, String binding, String proof) {
        var request = new MockHttpServletRequest("POST", path);
        request.setSecure(true);
        if (origin != null) request.addHeader("Origin", origin);
        if (binding != null) request.setCookies(new Cookie(COOKIE, binding));
        if (proof != null) request.addHeader(HEADER, proof);
        return request;
    }

    private boolean accepted(MockHttpServletRequest request) {
        try {
            gate.checkThen(request, credentials::incrementAndGet);
            return true;
        } catch (CustomerPreAuth.Forbidden denied) {
            return false;
        }
    }

    @Test
    void rejectsInvalidInputsBeforeProcessingOnBothPaths() {
        for (String path : new String[]{LOGIN, SIGNUP}) {
            var context = gate.issue();
            String binding = context.binding();
            String proof = context.proof();
            assertThat(context.toString().contains(binding) || context.toString().contains(proof)).isFalse();
            for (String origin : new String[]{null, "null", "http://customer.example", ORIGIN + ":9443",
                    ORIGIN + "/", ORIGIN + ".invalid", ORIGIN + ", " + ORIGIN}) {
                var wrong = request(path, origin, binding, proof);
                wrong.addHeader("X-Forwarded-Host", "customer.example");
                assertThat(accepted(wrong)).isFalse();
            }
            for (String field : new String[]{"Origin", HEADER}) {
                var repeated = request(path, ORIGIN, binding, proof);
                repeated.addHeader(field, repeated.getHeader(field));
                assertThat(accepted(repeated)).isFalse();
            }
            var duplicate = request(path, ORIGIN, binding, proof);
            duplicate.setCookies(new Cookie(COOKIE, binding), new Cookie(COOKIE, binding));
            assertThat(accepted(duplicate)).isFalse();
            assertThat(accepted(request(path, ORIGIN, null, proof))).isFalse();
            assertThat(accepted(request(path, ORIGIN, binding, null))).isFalse();
            assertThat(accepted(request(path, ORIGIN, binding, proof + "," + proof))).isFalse();
            var insecure = request(path, ORIGIN, binding, proof);
            insecure.setSecure(false);
            assertThat(accepted(insecure)).isFalse();
            var read = request(path, ORIGIN, binding, proof);
            read.setMethod("GET");
            assertThat(accepted(read)).isFalse();
            assertThat(accepted(request("/api/v1/command/login", ORIGIN, binding, proof))).isFalse();
            assertThat(credentials.get()).isZero();
            assertThat(accepted(request(path, ORIGIN, binding, proof))).isTrue();
            assertThat(accepted(request(path, ORIGIN, binding, proof))).isFalse();
            assertThat(credentials.getAndSet(0)).isOne();
        }
    }

    @Test
    void contextsAreBoundExpireAndReleaseCapacity() {
        var a = gate.issue();
        var b = gate.issue();
        assertThatThrownBy(gate::issue).isInstanceOf(IllegalStateException.class);
        assertThat(accepted(request(LOGIN, ORIGIN, a.binding(), b.proof()))).isFalse();
        elapsed.set(Duration.ofMinutes(5).toNanos() - 1);
        assertThat(accepted(request(SIGNUP, ORIGIN, b.binding(), b.proof()))).isTrue();
        elapsed.incrementAndGet();
        assertThat(accepted(request(LOGIN, ORIGIN, a.binding(), a.proof()))).isFalse();
        assertThat(credentials.get()).isOne();
        gate.issue();
        gate.issue();
    }

    @Test
    void concurrentReuseAdmitsOnlyOneCredentialCheck() throws Exception {
        var context = gate.issue();
        var start = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.<Boolean>submit(() -> {
                start.await(5, TimeUnit.SECONDS);
                return accepted(request(LOGIN, ORIGIN, context.binding(), context.proof()));
            });
            start.await(5, TimeUnit.SECONDS);
            boolean other = accepted(request(SIGNUP, ORIGIN, context.binding(), context.proof()));
            assertThat(first.get(5, TimeUnit.SECONDS) ^ other).isTrue();
        }
        assertThat(credentials.get()).isOne();
    }

    @Test
    void credentialFailureStillConsumesTheProof() {
        var context = gate.issue();
        var attempt = request(LOGIN, ORIGIN, context.binding(), context.proof());
        assertThatThrownBy(() -> gate.checkThen(attempt, () -> {
            credentials.incrementAndGet();
            throw new IllegalStateException("synthetic failure");
        })).isInstanceOf(IllegalStateException.class);
        assertThat(accepted(attempt)).isFalse();
        assertThat(credentials.get()).isOne();
    }

    @Test
    void newInstanceFailsClosedAndUnusedContextsExpire() {
        var context = gate.issue();
        var attempt = request(SIGNUP, ORIGIN, context.binding(), context.proof());
        var restarted = new CustomerPreAuth(ORIGIN);
        assertThatThrownBy(() -> restarted.checkThen(attempt, credentials::incrementAndGet))
                .isInstanceOf(CustomerPreAuth.Forbidden.class);
        gate.issue();
        elapsed.set(Duration.ofMinutes(5).toNanos());
        gate.issue();
        gate.issue();
        assertThat(accepted(attempt)).isFalse();
        assertThat(credentials.get()).isZero();
    }

    @Test
    void loopbackModeAcceptsOnlyTheLocalPortOverTheLoopbackInterface() {
        var local = CustomerPreAuth.loopback(elapsed::get, 8);
        assertThat(local.cookieName()).isEqualTo("zk-preauth");
        java.util.function.Function<MockHttpServletRequest, Boolean> admits = request -> {
            try {
                local.checkThen(request, credentials::incrementAndGet);
                return true;
            } catch (CustomerPreAuth.Forbidden denied) {
                return false;
            }
        };
        java.util.function.BiFunction<String, String, MockHttpServletRequest> build = (origin, cookie) -> {
            var context = local.issue();
            var request = new MockHttpServletRequest("POST", LOGIN);
            request.setLocalAddr("127.0.0.1");
            request.setRemoteAddr("127.0.0.1");
            request.setLocalPort(8080);
            request.addHeader("Origin", origin);
            request.setCookies(new Cookie(cookie, context.binding()));
            request.addHeader(HEADER, context.proof());
            return request;
        };
        for (String origin : new String[]{"http://localhost:8080", "https://127.0.0.1:8080", "http://127.0.0.1:8081",
                "http://127.0.0.1"}) {
            assertThat(admits.apply(build.apply(origin, "zk-preauth"))).as(origin).isFalse();
        }
        assertThat(admits.apply(build.apply("http://127.0.0.1:8080", COOKIE))).isFalse();
        var remote = build.apply("http://127.0.0.1:8080", "zk-preauth");
        remote.setRemoteAddr("192.0.2.7");
        assertThat(admits.apply(remote)).isFalse();
        var exposed = build.apply("http://127.0.0.1:8080", "zk-preauth");
        exposed.setLocalAddr("192.0.2.1");
        assertThat(admits.apply(exposed)).isFalse();
        assertThat(credentials.get()).isZero();
        assertThat(admits.apply(build.apply("http://127.0.0.1:8080", "zk-preauth"))).isTrue();
        assertThat(credentials.get()).isOne();
    }

    @Test
    void requiresConfiguredHttpsOrigin() {
        for (var origin : new String[]{"http://customer.example", ORIGIN + "/login", "https://a@b.example",
                ORIGIN + "?q", ORIGIN + "#fragment", "null"}) {
            assertThatThrownBy(() -> new CustomerPreAuth(origin, elapsed::get, 2))
                    .isInstanceOf(IllegalArgumentException.class);
        }
    }
}
