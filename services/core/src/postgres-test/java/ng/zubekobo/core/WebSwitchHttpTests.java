package ng.zubekobo.core;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The M5 switch as it runs locally: customer accounts on and the new pages on together. "/" is the new
 * homepage with the fonts-allowing policy, /classic is the previous page with its own policy, old
 * /preview links move to the root, and the API, demo and Command routes are not shadowed.
 */
class WebSwitchHttpTests extends CustomerHttpTest {
    static final Path OUT;

    static {
        try {
            OUT = Files.createTempDirectory("zk-switch");
            Files.writeString(OUT.resolve("index.html"), "<!doctype html><title>new home</title>");
            Files.writeString(OUT.resolve("dashboard.html"), "<!doctype html><title>new dashboard</title>");
            Files.writeString(OUT.resolve("404.html"), "<!doctype html><title>not found</title>");
        } catch (Exception e) {
            throw new ExceptionInInitializerError(e);
        }
    }

    @DynamicPropertySource
    static void web(DynamicPropertyRegistry props) {
        props.add("zubekobo.web.root", OUT::toString);
    }

    private final HttpClient noRedirects = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build();

    @Test
    void newPagesAtTheRootAndThePreviousPagesAtClassic() throws Exception {
        var home = get("/", null);
        assertThat(home.statusCode()).isEqualTo(200);
        assertThat(home.body()).contains("<title>new home</title>");
        assertThat(home.headers().firstValue("Content-Security-Policy").orElse("")).isEqualTo(WebPages.CSP);
        assertThat(get("/dashboard", null).body()).contains("<title>new dashboard</title>");

        var classic = get("/classic", null);
        assertThat(classic.statusCode()).isEqualTo(200);
        assertThat(classic.body()).contains("Create account").contains("Try demo");
        assertThat(classic.headers().firstValue("Content-Security-Policy").orElse(""))
                .contains("default-src 'none'").doesNotContain("font-src");
        for (String path : new String[]{"/account.css", "/account.js", "/wallet.html"}) {
            assertThat(get(path, null).statusCode()).as(path).isEqualTo(200);
        }

        var moved = noRedirects.send(HttpRequest.newBuilder(URI.create(origin() + "/preview/dashboard"))
                .timeout(Duration.ofSeconds(5)).GET().build(), HttpResponse.BodyHandlers.discarding());
        assertThat(moved.statusCode()).isEqualTo(301);
        assertThat(moved.headers().firstValue("Location").orElse("")).isEqualTo("/dashboard");

        // The customer API still answers as before behind the new pages.
        assertThat(get("/api/v1/customer/me", null).statusCode()).isEqualTo(401);
        var session = customer("switch_ada", "Switch Ada");
        assertThat(me(session).get("wallet").get("accountNumber").asString()).matches("[0-9]{10}");
        assertThat(get("/health/ready", null).statusCode()).isEqualTo(200);
    }
}
