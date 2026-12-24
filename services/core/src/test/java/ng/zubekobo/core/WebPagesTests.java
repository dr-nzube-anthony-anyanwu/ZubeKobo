package ng.zubekobo.core;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import static org.assertj.core.api.Assertions.assertThat;

// Serves a tiny stand-in export from a temporary folder at the root. No database, no Node build needed.
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.autoconfigure.exclude=" +
                "org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration," +
                "org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration")
class WebPagesTests {
    static final Path OUT;
    static final Path SECRET;

    static {
        try {
            Path parent = Files.createTempDirectory("zk-web");
            OUT = Files.createDirectory(parent.resolve("out"));
            Files.writeString(OUT.resolve("index.html"), "<!doctype html><title>home</title>");
            Files.writeString(OUT.resolve("login.html"), "<!doctype html><title>login</title>");
            Files.writeString(OUT.resolve("404.html"), "<!doctype html><title>not found</title>");
            Files.createDirectories(OUT.resolve("_next/static/chunks"));
            Files.writeString(OUT.resolve("_next/static/chunks/app.js"), "console.log(1)");
            Files.write(OUT.resolve("_next/static/font.woff2"), new byte[] {0x77, 0x4f, 0x46, 0x32});
            Files.createDirectories(OUT.resolve("brand"));
            Files.writeString(OUT.resolve("brand/icon.svg"), "<svg xmlns=\"http://www.w3.org/2000/svg\"/>");
            SECRET = Files.writeString(parent.resolve("secret.txt"), "outside the export");
        } catch (Exception e) {
            throw new ExceptionInInitializerError(e);
        }
    }

    @DynamicPropertySource
    static void root(DynamicPropertyRegistry registry) {
        registry.add("zubekobo.web.root", OUT::toString);
    }

    @LocalServerPort int port;
    private final HttpClient client = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build();

    private HttpResponse<String> request(String method, String path) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(5))
                .method(method, HttpRequest.BodyPublishers.noBody()).build();
        return client.send(request, HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void servesThePagesAtTheRootWithTheStrictPolicy() throws Exception {
        for (String path : new String[] {"/", "/login"}) {
            var page = request("GET", path);
            assertThat(page.statusCode()).as(path).isEqualTo(200);
            assertThat(page.body()).contains(path.equals("/") ? "<title>home</title>" : "<title>login</title>");
            assertThat(page.headers().firstValue("Content-Type").orElse("")).startsWith("text/html");
            assertThat(page.headers().firstValue("Content-Security-Policy").orElse("")).isEqualTo(WebPages.CSP);
            assertThat(page.headers().firstValue("X-Content-Type-Options").orElse("")).isEqualTo("nosniff");
            assertThat(page.headers().firstValue("Permissions-Policy").orElse("")).isEqualTo("camera=(self), microphone=(), geolocation=()");
            assertThat(page.headers().firstValue("Set-Cookie")).isEmpty();
            assertThat(page.headers().firstValue("Cross-Origin-Opener-Policy").orElse("")).isEqualTo("same-origin");
            assertThat(page.headers().firstValue("Cross-Origin-Embedder-Policy").orElse("")).isEqualTo("require-corp");
            assertThat(page.headers().firstValue("Cross-Origin-Resource-Policy").orElse("")).isEqualTo("same-origin");
        }
        var script = request("GET", "/_next/static/chunks/app.js");
        assertThat(script.statusCode()).isEqualTo(200);
        assertThat(script.headers().firstValue("Content-Type").orElse("")).contains("javascript");
        assertThat(request("GET", "/_next/static/font.woff2").headers().firstValue("Content-Type").orElse("")).isEqualTo("font/woff2");
        assertThat(request("GET", "/brand/icon.svg").statusCode()).isEqualTo(200);
        assertThat(request("HEAD", "/login").statusCode()).isEqualTo(200);
    }

    @Test
    void oldPreviewAddressesMovePermanentlyToTheRoot() throws Exception {
        var home = request("GET", "/preview");
        assertThat(home.statusCode()).isEqualTo(301);
        assertThat(home.headers().firstValue("Location").orElse("")).isEqualTo("/");
        assertThat(request("GET", "/preview/").headers().firstValue("Location").orElse("")).isEqualTo("/");
        var page = request("GET", "/preview/login?notice=ended");
        assertThat(page.statusCode()).isEqualTo(301);
        assertThat(page.headers().firstValue("Location").orElse("")).isEqualTo("/login?notice=ended");
        // Never anywhere but this origin.
        for (String path : new String[] {"/preview//evil.example", "/preview/%2F%2Fevil.example", "/preview/..%2fsecret.txt"}) {
            var response = request("GET", path);
            assertThat(response.headers().firstValue("Location").orElse("/")).as(path).startsWith("/").doesNotStartWith("//");
            assertThat(response.statusCode()).as(path).isNotEqualTo(200);
        }
    }

    @Test
    void servesNothingElse() throws Exception {
        var missing = request("GET", "/_next/missing.js");
        assertThat(missing.statusCode()).isEqualTo(404);
        assertThat(missing.body()).contains("<title>not found</title>");
        assertThat(missing.headers().firstValue("Content-Security-Policy").orElse("")).isEqualTo(WebPages.CSP);
        assertThat(request("GET", "/brand/").statusCode()).isEqualTo(404);
        // Only the export's own pages are routed here; other top-level names stay denied by default.
        assertThat(request("GET", "/nowhere").statusCode()).isEqualTo(403);
        assertThat(request("GET", "/404").statusCode()).isEqualTo(403);
        assertThat(request("GET", "/health/ready").statusCode()).isEqualTo(200);
        for (String path : new String[] {"/_next/../../secret.txt", "/_next/%2e%2e/%2e%2e/secret.txt",
                "/brand/..%2f..%2fsecret.txt", "/brand/%2e%2e%2f%2e%2e%2fsecret.txt"}) {
            var response = request("GET", path);
            assertThat(response.body()).as(path).doesNotContain("outside the export");
            assertThat(response.statusCode()).as(path).isNotEqualTo(200);
        }
        assertThat(Files.readString(SECRET)).isEqualTo("outside the export");
        for (String method : new String[] {"POST", "PUT", "DELETE", "PATCH"}) {
            assertThat(request(method, "/login").statusCode()).as(method).isEqualTo(403);
            assertThat(request(method, "/").statusCode()).as(method).isEqualTo(403);
        }
    }
}
