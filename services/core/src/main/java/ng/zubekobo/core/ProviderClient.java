package ng.zubekobo.core;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.CancellationException;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/** One signed attempt at a time. Only the caller can schedule a later lookup. */
final class ProviderClient {
    enum Outcome { SUCCESS, FAILED, PENDING, UNKNOWN, CONFLICT }
    record Result(String reference, Outcome outcome) {}
    record Reply(int code, String trace, String contentType, String body) {
        @Override public String toString() { return "Provider reply " + code; }
    }

    @FunctionalInterface
    interface Transport {
        // Return immediately. Report transport failures through the future.
        CompletableFuture<Reply> send(ProviderSigner.Request request);
    }

    private static final JsonMapper JSON = JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY, DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .build();
    private static final int MAX_BYTES = 16 * 1024;

    private final ProviderSigner signer;
    private final Clock clock;
    private final Transport transport;

    ProviderClient(byte[] key, Clock clock, Transport transport) {
        this.signer = new ProviderSigner(key, clock);
        this.clock = clock;
        this.transport = Objects.requireNonNull(transport);
    }

    Result submit(String ref, UUID paymentId, long kobo, ProviderSigner.Scenario scenario, String trace) {
        return new Result(ref, attempt(signer.submit(ref, paymentId, kobo, scenario, trace)));
    }

    Result lookup(String ref, String trace) {
        return new Result(ref, attempt(signer.lookup(ref, trace)));
    }

    private Outcome attempt(ProviderSigner.Request request) {
        long deadline = Long.parseLong(request.headers().get("X-Deadline"));
        if (Thread.currentThread().isInterrupted() || clock.millis() >= deadline) return Outcome.UNKNOWN;
        var pending = transport.send(request);
        try {
            long remaining = Math.min(3000, deadline - clock.millis());
            if (remaining <= 0) {
                pending.cancel(true);
                return Outcome.UNKNOWN;
            }
            Reply reply = pending.get(remaining, TimeUnit.MILLISECONDS);
            if (clock.millis() >= deadline) return Outcome.UNKNOWN;
            return classify(reply, request.headers().get("X-Trace-Id"));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            pending.cancel(true);
            return Outcome.UNKNOWN;
        } catch (TimeoutException e) {
            // Ending the local wait says nothing about a provider write.
            pending.cancel(true);
            return Outcome.UNKNOWN;
        } catch (ExecutionException | CancellationException e) {
            return Outcome.UNKNOWN;
        }
    }

    private static Outcome classify(Reply reply, String trace) {
        if (reply == null || !trace.equals(reply.trace())) return Outcome.UNKNOWN;
        if (reply.code() == 409) return Outcome.CONFLICT;
        if (reply.code() != 200 || !"application/json".equals(reply.contentType())) return Outcome.UNKNOWN;
        String body = reply.body();
        if (body == null || body.length() > MAX_BYTES || body.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES) {
            return Outcome.UNKNOWN;
        }
        try {
            var node = JSON.readTree(body);
            if (node == null || !node.isObject() || node.size() != 1 || !node.has("status")
                    || !node.get("status").isString()) return Outcome.UNKNOWN;
            return switch (node.get("status").asString()) {
                case "SUCCESS" -> Outcome.SUCCESS;
                case "FAILED" -> Outcome.FAILED;
                case "PENDING" -> Outcome.PENDING;
                default -> Outcome.UNKNOWN;
            };
        } catch (JacksonException e) {
            return Outcome.UNKNOWN;
        }
    }
}
