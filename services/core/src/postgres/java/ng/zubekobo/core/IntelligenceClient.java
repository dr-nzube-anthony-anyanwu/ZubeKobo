package ng.zubekobo.core;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * M4: the Java side of the intelligence service (services/intelligence). Every request is signed with the
 * shared key: hex HMAC-SHA256 over timestamp, path and body. The service is advice only: any failure,
 * timeout or switched-off flag returns empty, and callers fall back to rules and templates. Never logs a
 * key, a body or an answer.
 */
final class IntelligenceClient {
    private static final Logger LOG = LoggerFactory.getLogger(IntelligenceClient.class);
    private static final JsonMapper JSON = JsonMapper.builder().build();

    record Score(double score, double threshold, String modelVersion, List<String> reasons) {}
    record Fact(String id, String label, String value) {}
    record Explanation(String text, List<String> evidenceIds) {}

    private final URI base;
    private final byte[] key;
    private final HttpClient http;
    private final Duration scoreTimeout;
    private final Duration explainTimeout;

    private IntelligenceClient(URI base, byte[] key, Duration scoreTimeout, Duration explainTimeout) {
        this.base = base;
        this.key = key;
        this.scoreTimeout = scoreTimeout;
        this.explainTimeout = explainTimeout;
        this.http = HttpClient.newBuilder().connectTimeout(Duration.ofMillis(400))
                .followRedirects(HttpClient.Redirect.NEVER).build();
    }

    /** Empty when switched off or without a key; then everything uses rules and templates. */
    static Optional<IntelligenceClient> create(boolean enabled, String url, String key) {
        if (!enabled) return Optional.empty();
        if (key == null || key.strip().length() < 32) {
            LOG.warn("Intelligence is enabled but zubekobo.intelligence.key is missing: using rules and templates.");
            return Optional.empty();
        }
        URI uri = URI.create(url.endsWith("/") ? url.substring(0, url.length() - 1) : url);
        if (!"http".equals(uri.getScheme()) || !("127.0.0.1".equals(uri.getHost()) || "localhost".equals(uri.getHost()))) {
            throw new IllegalStateException("The intelligence service must run on this computer (127.0.0.1)");
        }
        return Optional.of(new IntelligenceClient(uri, key.strip().getBytes(StandardCharsets.US_ASCII),
                Duration.ofMillis(900), Duration.ofSeconds(9)));
    }

    Optional<Score> score(RiskEngine.Facts f) {
        var body = new LinkedHashMap<String, Object>();
        body.put("amountKobo", f.amountKobo());
        body.put("medianKobo", f.medianKobo());
        body.put("priorCount", f.priorCount());
        body.put("newRecipient", f.newRecipient());
        body.put("newDevice", f.newDevice());
        body.put("lagosHour", f.lagosHour());
        body.put("paymentsLastHour", f.paymentsLastHour());
        body.put("recentFailures", f.recentFailures());
        body.put("recentRecovery", f.recentRecovery());
        body.put("accountAgeDays", f.accountAgeDays());
        return post("/v1/score", body, scoreTimeout).flatMap(node -> {
            if (!node.has("score") || !node.has("threshold") || !node.has("modelVersion")) return Optional.empty();
            double score = node.get("score").asDouble(), threshold = node.get("threshold").asDouble();
            if (!(score >= 0 && score <= 1 && threshold >= 0 && threshold <= 1)) return Optional.empty();
            var reasons = new java.util.ArrayList<String>();
            for (JsonNode r : node.path("reasons")) {
                String s = r.asString();
                if (s.matches("[a-z0-9_]{1,30}")) reasons.add(s);
            }
            String version = node.get("modelVersion").asString();
            if (!version.matches("[A-Za-z0-9._-]{1,60}")) return Optional.empty();
            return Optional.of(new Score(score, threshold, version, List.copyOf(reasons)));
        });
    }

    /** subject: an opaque hash (a customer or a case), used by the service for its per-subject daily cap. */
    Optional<Explanation> explain(String task, String subject, List<Fact> facts) {
        var evidence = facts.stream().map(f -> Map.of("id", f.id(), "label", f.label(), "value", f.value())).toList();
        return post("/v1/explain", Map.of("task", task, "subject", subject, "evidence", evidence), explainTimeout)
                .flatMap(node -> {
                    if (!"model".equals(node.path("source").asString())) return Optional.empty();
                    String text = node.path("text").asString();
                    var ids = new java.util.ArrayList<String>();
                    for (JsonNode id : node.path("evidenceIds")) ids.add(id.asString());
                    var known = facts.stream().map(Fact::id).toList();
                    // The service checked the answer; Java still refuses unknown ids or an oversized text.
                    if (text == null || text.isBlank() || text.length() > 600 || ids.isEmpty() || !known.containsAll(ids)) {
                        return Optional.empty();
                    }
                    return Optional.of(new Explanation(text.strip(), List.copyOf(ids)));
                });
    }

    private Optional<JsonNode> post(String path, Object payload, Duration timeout) {
        try {
            byte[] body = JSON.writeValueAsBytes(payload);
            String ts = Long.toString(System.currentTimeMillis() / 1000);
            var mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key, "HmacSHA256"));
            mac.update((ts + "\n" + path + "\n").getBytes(StandardCharsets.US_ASCII));
            String signature = HexFormat.of().formatHex(mac.doFinal(body));
            var request = HttpRequest.newBuilder(base.resolve(path)).timeout(timeout)
                    .header("Content-Type", "application/json").header("X-ZK-Timestamp", ts)
                    .header("X-ZK-Signature", signature).POST(HttpRequest.BodyPublishers.ofByteArray(body)).build();
            var response = http.send(request, HttpResponse.BodyHandlers.ofByteArray());
            if (response.statusCode() != 200 || response.body().length > 16_384) {
                LOG.warn("Intelligence service answered {} on {}: using the fallback", response.statusCode(), path);
                return Optional.empty();
            }
            return Optional.of(JSON.readTree(response.body()));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return Optional.empty();
        } catch (java.io.IOException | GeneralSecurityException | RuntimeException e) {
            LOG.warn("Intelligence service unavailable on {} ({}): using the fallback", path, e.getClass().getSimpleName());
            return Optional.empty();
        }
    }
}
