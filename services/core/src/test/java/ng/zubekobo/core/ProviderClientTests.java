package ng.zubekobo.core;

import java.io.IOException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.time.InstantSource;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

import static ng.zubekobo.core.ProviderClient.Outcome.*;
import static org.assertj.core.api.Assertions.assertThat;

class ProviderClientTests {
    private static final String TRACE = "trace-1";
    private static final String REF = "ref-1";
    private static final String FAILURE = "{\"status\":\"FAILED\"}";
    private final byte[] key = new SecureRandom().generateSeed(32);
    private final Clock clock = Clock.fixed(Instant.ofEpochMilli(1800000000000L), ZoneOffset.UTC);

    private ProviderClient.Reply reply(int code, String body) {
        return new ProviderClient.Reply(code, TRACE, "application/json", body);
    }

    private ProviderClient.Outcome lookup(ProviderClient.Reply response) {
        var client = new ProviderClient(key, clock, request -> CompletableFuture.completedFuture(response));
        var result = client.lookup(REF, TRACE);
        assertThat(result.reference()).isEqualTo(REF);
        return result.outcome();
    }

    @Test
    void onlyExplicitMatchingDecisionsAreFinal() {
        assertThat(lookup(reply(200, FAILURE))).isEqualTo(FAILED);
        assertThat(lookup(reply(200, "{\"status\":\"SUCCESS\"}\n"))).isEqualTo(SUCCESS);
        assertThat(lookup(reply(200, "{\"status\":\"PENDING\"}"))).isEqualTo(PENDING);
        for (int code : new int[]{204, 301, 400, 401, 404, 429, 500, 503}) {
            assertThat(lookup(reply(code, FAILURE))).isEqualTo(UNKNOWN);
        }
        assertThat(lookup(reply(409, FAILURE))).isEqualTo(CONFLICT);
        assertThat(lookup(new ProviderClient.Reply(200, "other", "application/json", FAILURE))).isEqualTo(UNKNOWN);
        assertThat(lookup(new ProviderClient.Reply(200, TRACE, "text/plain", FAILURE))).isEqualTo(UNKNOWN);
    }

    @Test
    void rejectsMalformedOrAmbiguousBodies() {
        for (String body : new String[]{null, "", "null", "{}", "[]", "{", FAILURE + "{}",
                "{\"status\":null}", "{\"status\":123}", "{\"status\":\"failed\"}",
                "{\"status\":\"UNKNOWN\"}", "{\"status\":\"SUCCESS\",\"status\":\"FAILED\"}",
                "{\"status\":\"FAILED\",\"extra\":true}", FAILURE + " ".repeat(16384)}) {
            assertThat(lookup(reply(200, body))).isEqualTo(UNKNOWN);
        }
    }

    @Test
    void lostSubmissionRecoversOnlyByExplicitLookupOnOriginalReference() {
        var requests = new ArrayList<ProviderSigner.Request>();
        var client = new ProviderClient(key, clock, request -> {
            requests.add(request);
            if (requests.size() == 1) return CompletableFuture.failedFuture(new IOException());
            return CompletableFuture.completedFuture(reply(200, "{\"status\":\"SUCCESS\"}"));
        });
        var lost = client.submit(REF, UUID.randomUUID(), 100, ProviderSigner.Scenario.DELAYED_SUCCESS, TRACE);
        assertThat(lost.outcome()).isEqualTo(UNKNOWN);
        assertThat(lost.reference()).isEqualTo(REF);
        assertThat(requests).hasSize(1);
        var recovered = client.lookup(lost.reference(), TRACE);
        assertThat(recovered.outcome()).isEqualTo(SUCCESS);
        assertThat(requests).extracting(ProviderSigner.Request::method).containsExactly("PUT", "GET");
        assertThat(requests.getLast().path()).isEqualTo(requests.getFirst().path());
        assertThat(requests.getLast().headers().get("X-Nonce")
                .equals(requests.getFirst().headers().get("X-Nonce"))).isFalse();
    }

    @Test
    void evenACompletedFailureAtTheDeadlineIsUncertain() {
        var now = new AtomicReference<>(clock.instant());
        InstantSource source = now::get;
        var client = new ProviderClient(key, source.withZone(ZoneOffset.UTC), request -> {
            now.set(clock.instant().plusSeconds(3));
            return CompletableFuture.completedFuture(reply(200, FAILURE));
        });
        assertThat(client.lookup(REF, TRACE).outcome()).isEqualTo(UNKNOWN);
    }

    @Test
    void cancelledExchangePreservesReference() {
        var cancelled = new CompletableFuture<ProviderClient.Reply>();
        cancelled.cancel(true);
        var client = new ProviderClient(key, clock, request -> cancelled);
        assertThat(client.lookup(REF, TRACE)).isEqualTo(new ProviderClient.Result(REF, UNKNOWN));
    }

    @Test
    @Timeout(value = 8, unit = TimeUnit.SECONDS)
    void unansweredCallStopsAtSignedDeadline() {
        var unanswered = new CompletableFuture<ProviderClient.Reply>();
        var client = new ProviderClient(key, clock, request -> unanswered);
        var result = client.lookup(REF, TRACE);
        assertThat(result.reference()).isEqualTo(REF);
        assertThat(result.outcome()).isEqualTo(UNKNOWN);
        assertThat(unanswered.isCancelled()).isTrue();
    }
}
