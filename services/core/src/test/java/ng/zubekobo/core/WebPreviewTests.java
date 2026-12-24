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

// Serves a tiny stand-in export from a temporary folder. No database, no Node build needed.
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.autoconfigure.exclude=" +
                "org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration," +
                "org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration")
class WebPreviewTests {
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
    private final HttpClient client = HttpClient.newHttpClient();

    private HttpResponse<String> request(String method, String path) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(5))
                .method(method, HttpRequest.BodyPublishers.noBody()).build();
        return client.send(request, HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void servesPagesWithTheStrictPolicy() throws Exception {
        for (String path : new String[] {"/preview", "/preview/", "/preview/index.html"}) {
            var home = request("GET", path);
            assertThat(home.statusCode()).as(path).isEqualTo(200);
            assertThat(home.body()).contains("<title>home</title>");
            assertThat(home.headers().firstValue("Content-Type").orElse("")).startsWith("text/html");
            assertThat(home.headers().firstValue("Content-Security-Policy").orElse("")).isEqualTo(WebPreview.CSP);
            assertThat(home.headers().firstValue("X-Content-Type-Options").orElse("")).isEqualTo("nosniff");
            assertThat(home.headers().firstValue("Permissions-Policy").orElse("")).isEqualTo("camera=(self), microphone=(), geolocation=()");
            assertThat(home.headers().firstValue("Set-Cookie")).isEmpty();
        }
        assertThat(request("GET", "/preview/login").body()).contains("<title>login</title>");
        var script = request("GET", "/preview/_next/static/chunks/app.js");
        assertThat(script.statusCode()).isEqualTo(200);
        assertThat(script.headers().firstValue("Content-Type").orElse("")).contains("javascript");
        assertThat(request("GET", "/preview/_next/static/font.woff2").headers().firstValue("Content-Type").orElse(""))
                .isEqualTo("font/woff2");
    }

    @Test
    void servesNothingElse() throws Exception {
        var missing = request("GET", "/preview/missing");
        assertThat(missing.statusCode()).isEqualTo(404);
        assertThat(missing.body()).contains("<title>not found</title>");
        assertThat(missing.headers().firstValue("Content-Security-Policy").orElse("")).isEqualTo(WebPreview.CSP);
        assertThat(request("GET", "/preview/missing.js").statusCode()).isEqualTo(404);
        assertThat(request("GET", "/preview/_next/").statusCode()).isEqualTo(404);
        for (String path : new String[] {"/preview/../secret.txt", "/preview/%2e%2e/secret.txt",
                "/preview/..%2fsecret.txt", "/preview/%2e%2e%2fsecret.txt"}) {
            var response = request("GET", path);
            assertThat(response.body()).as(path).doesNotContain("outside the export");
            assertThat(response.statusCode()).as(path).isNotEqualTo(200);
        }
        assertThat(Files.readString(SECRET)).isEqualTo("outside the export");
        for (String method : new String[] {"POST", "PUT", "DELETE", "PATCH"}) {
            assertThat(request(method, "/preview/login").statusCode()).as(method).isEqualTo(403);
        }
        // The existing pages and API are not served by this handler.
        assertThat(request("GET", "/previewx").statusCode()).isNotEqualTo(200);
    }
}
