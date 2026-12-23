package ng.zubekobo.core;

import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Pattern;

/**
 * In-process stand-in for the Go simulator, following contracts/provider-v1.md scenarios.
 * Tests can hold delayed decisions and lose replies. It never sees a ledger.
 */
final class StubPay implements ProviderClient.Transport {
    private static final Pattern SCENARIO = Pattern.compile("\"scenario\":\"([A-Z_]+)\"");
    private final Map<String, String> scenarios = new ConcurrentHashMap<>();
    private final Set<String> released = ConcurrentHashMap.newKeySet();
    final Set<String> loseNextReply = ConcurrentHashMap.newKeySet();
    final AtomicInteger puts = new AtomicInteger();
    final AtomicInteger gets = new AtomicInteger();
    volatile boolean loseAllReplies;

    /** Let delayed scenarios for this reference reach their final result. */
    void decide(String ref) { released.add(ref); }

    void decideAll() { released.addAll(scenarios.keySet()); }

    @Override
    public CompletableFuture<ProviderClient.Reply> send(ProviderSigner.Request request) {
        String ref = request.path().substring(request.path().lastIndexOf('/') + 1);
        String status;
        if ("PUT".equals(request.method())) {
            puts.incrementAndGet();
            var match = SCENARIO.matcher(request.body());
            if (!match.find()) return reply(request, 400, null);
            scenarios.putIfAbsent(ref, match.group(1));
        } else {
            gets.incrementAndGet();
            if (!scenarios.containsKey(ref)) return reply(request, 404, null);
        }
        String scenario = scenarios.get(ref);
        status = switch (scenario) {
            case "IMMEDIATE_SUCCESS" -> "SUCCESS";
            case "IMMEDIATE_FAILURE" -> "FAILED";
            case "DELAYED_SUCCESS" -> released.contains(ref) ? "SUCCESS" : "PENDING";
            case "DELAYED_FAILURE" -> released.contains(ref) ? "FAILED" : "PENDING";
            default -> null;
        };
        // The provider recorded the request, but the reply never reaches Java.
        if (loseAllReplies || loseNextReply.remove(ref)) {
            return CompletableFuture.failedFuture(new java.io.IOException("simulated lost reply"));
        }
        return reply(request, 200, status);
    }

    private static CompletableFuture<ProviderClient.Reply> reply(ProviderSigner.Request request, int code, String status) {
        String trace = request.headers().get("X-Trace-Id");
        String body = status == null ? "" : "{\"status\":\"" + status + "\"}";
        return CompletableFuture.completedFuture(new ProviderClient.Reply(code, trace,
                status == null ? null : "application/json", body));
    }
}
