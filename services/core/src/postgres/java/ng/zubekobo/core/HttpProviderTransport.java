package ng.zubekobo.core;

import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.cert.CertificateFactory;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.TrustManagerFactory;

/**
 * HTTPS transport to the local Go simulator. Trusts only the simulator's own certificate (pinned),
 * TLS 1.3, no redirects, at most 16 KiB read from a reply. Returns at once; failures arrive in the future.
 */
final class HttpProviderTransport implements ProviderClient.Transport {
    private static final int MAX_BYTES = 16 * 1024;
    private final HttpClient client;
    private final URI base;

    HttpProviderTransport(URI base, Path pinnedCertificate) {
        if (!"https".equals(base.getScheme()) || !"127.0.0.1".equals(base.getHost())) {
            throw new IllegalArgumentException("The payment simulator must be https://127.0.0.1");
        }
        this.base = base;
        try (InputStream pem = Files.newInputStream(pinnedCertificate)) {
            var trust = KeyStore.getInstance(KeyStore.getDefaultType());
            trust.load(null, null);
            trust.setCertificateEntry("zubekobo-pay", CertificateFactory.getInstance("X.509").generateCertificate(pem));
            var factory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            factory.init(trust);
            var tls = SSLContext.getInstance("TLSv1.3");
            tls.init(null, factory.getTrustManagers(), null);
            var params = new SSLParameters();
            params.setProtocols(new String[]{"TLSv1.3"});
            params.setEndpointIdentificationAlgorithm("HTTPS");
            client = HttpClient.newBuilder().sslContext(tls).sslParameters(params)
                    .followRedirects(HttpClient.Redirect.NEVER).connectTimeout(Duration.ofSeconds(2))
                    .version(HttpClient.Version.HTTP_1_1).build();
        } catch (Exception e) {
            throw new IllegalStateException("Payment simulator certificate unavailable", e);
        }
    }

    @Override
    public CompletableFuture<ProviderClient.Reply> send(ProviderSigner.Request request) {
        var builder = HttpRequest.newBuilder(base.resolve(request.path())).timeout(Duration.ofSeconds(3));
        request.headers().forEach(builder::header);
        builder.method(request.method(), request.body().isEmpty() ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(request.body(), StandardCharsets.UTF_8));
        return client.sendAsync(builder.build(), HttpResponse.BodyHandlers.ofInputStream()).thenApply(response -> {
            try (InputStream body = response.body()) {
                byte[] bytes = body.readNBytes(MAX_BYTES + 1);
                String text = bytes.length > MAX_BYTES ? null : new String(bytes, StandardCharsets.UTF_8);
                var types = response.headers().allValues("Content-Type");
                var traces = response.headers().allValues("X-Trace-Id");
                return new ProviderClient.Reply(response.statusCode(), traces.size() == 1 ? traces.getFirst() : null,
                        types.size() == 1 ? types.getFirst() : null, text);
            } catch (java.io.IOException e) {
                throw new java.io.UncheckedIOException(e);
            }
        });
    }
}
