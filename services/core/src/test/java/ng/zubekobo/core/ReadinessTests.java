package ng.zubekobo.core;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.availability.AvailabilityChangeEvent;
import org.springframework.boot.availability.ReadinessState;
import org.springframework.context.ApplicationContext;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.beans.factory.annotation.Value;

import static org.assertj.core.api.Assertions.assertThat;

// These HTTP checks never connect to a developer database, even with -Ppostgres.
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "spring.autoconfigure.exclude=" +
                "org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration," +
                "org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration")
class ReadinessTests {
    @LocalServerPort int port;
    @Autowired ApplicationContext context;
    @Value("${server.address}") String address;
    private final HttpClient client = HttpClient.newHttpClient();

    private HttpResponse<String> request(String method, String path) throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .timeout(Duration.ofSeconds(5))
                .method(method, HttpRequest.BodyPublishers.noBody()).build();
        return client.send(request, HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void exposesOnlyGenericReadiness() throws Exception {
        assertThat(address).isEqualTo("127.0.0.1");
        var response = request("GET", "/health/ready");
        assertThat(response.statusCode()).isEqualTo(200);
        assertThat(response.body()).isEqualTo("{\"status\":\"UP\"}");
        assertThat(response.headers().firstValue("Content-Type").orElse("")).startsWith("application/json");
        assertThat(response.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
        assertThat(response.headers().firstValue("Set-Cookie")).isEmpty();
    }

    @Test
    void newCustomerPagesAreOffByDefault() throws Exception {
        assertThat(context.getBeanNamesForType(WebPages.class)).isEmpty();
        for (String path : new String[] {"/login", "/dashboard", "/preview", "/_next/static/x.js"}) {
            assertThat(request("GET", path).statusCode()).as(path).isNotEqualTo(200);
        }
    }

    @Test
    void refusesTrafficWithoutExposingInternals() throws Exception {
        try {
            AvailabilityChangeEvent.publish(context, ReadinessState.REFUSING_TRAFFIC);
            var response = request("GET", "/health/ready");
            assertThat(response.statusCode()).isEqualTo(503);
            assertThat(response.body()).isEqualTo("{\"status\":\"DOWN\"}");
        } finally {
            AvailabilityChangeEvent.publish(context, ReadinessState.ACCEPTING_TRAFFIC);
        }
    }

    @Test
    void deniesOtherPathsAndMethodsWithoutLoginOrSession() throws Exception {
        for (String path : new String[]{"/", "/wallet.html", "/wallet.css", "/wallet.js", "/api/v1/sessions/current", "/login", "/logout", "/api/v1/accounts", "/actuator/env", "/health/ready/"}) {
            var response = request("GET", path);
            assertThat(response.statusCode()).as(path).isEqualTo(403);
            assertThat(response.headers().firstValue("Set-Cookie")).isEmpty();
            assertThat(response.headers().firstValue("WWW-Authenticate")).isEmpty();
        }
        assertThat(request("POST", "/health/ready").statusCode()).isEqualTo(403);
        assertThat(request("POST", "/api/v1/transfers").statusCode()).isEqualTo(403);
    }
}
