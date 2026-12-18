package ng.zubekobo.core;

import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.assertThat;

@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"zubekobo.sessions.enabled=true", "spring.jpa.hibernate.ddl-auto=none",
                "spring.jpa.open-in-view=false", "spring.datasource.hikari.connection-init-sql=SET ROLE zk_runtime"})
@org.springframework.test.annotation.DirtiesContext
abstract class CoreHttpTest {
    @Container static final PostgreSQLContainer db = TestDatabase.create();
    @LocalServerPort int port;
    @Autowired SessionStore sessions;
    final HttpClient client = HttpClient.newHttpClient();
    final JsonMapper json = JsonMapper.builder().build();

    @DynamicPropertySource
    static void configure(DynamicPropertyRegistry props) throws Exception {
        TestDatabase.provisionRuntime(db);
        for (String prefix : new String[]{"spring.datasource.", "spring.flyway."}) {
            props.add(prefix + "url", db::getJdbcUrl);
            props.add(prefix + (prefix.contains("flyway") ? "user" : "username"), db::getUsername);
            props.add(prefix + "password", db::getPassword);
        }
    }

    String origin() { return "http://127.0.0.1:" + port; }

    HttpResponse<String> call(String path, String cookie, String csrf, String origin) throws Exception {
        var req = HttpRequest.newBuilder(URI.create(origin() + "/api/v1/" + path)).timeout(Duration.ofSeconds(10));
        if (cookie != null) req.header("Cookie", cookie);
        if (csrf != null) req.header("X-CSRF-Token", csrf);
        if (origin != null) req.header("Origin", origin);
        if (path.startsWith("sessions") && !path.equals("sessions/current")) req.POST(HttpRequest.BodyPublishers.noBody());
        return client.send(req.build(), HttpResponse.BodyHandlers.ofString());
    }

    String body(Wallet wallet, String amount) {
        return """
                {"sourceId":"%s","targetId":"%s","amountKobo":%s,"currency":"NGN","kind":"INTERNAL"}
                """.formatted(wallet.account, wallet.beneficiary, amount);
    }

    HttpResponse<String> send(Wallet wallet, UUID key, String body) throws Exception {
        return submit(wallet, key.toString(), body, origin(), wallet.csrf);
    }

    HttpResponse<String> submit(Wallet wallet, String key, String body, String origin, String proof) throws Exception {
        var request = HttpRequest.newBuilder(URI.create(origin() + "/api/v1/transfers"))
                .timeout(Duration.ofSeconds(20))
                .header("Origin", origin).header("Cookie", wallet.cookie)
                .header("X-CSRF-Token", proof).header("Idempotency-Key", key)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body)).build();
        return client.send(request, HttpResponse.BodyHandlers.ofString());
    }

    static class Wallet {
        final String cookie, csrf, account, beneficiary;
        Wallet(HttpResponse<String> response, JsonMapper json) {
            assertThat(response.statusCode()).isEqualTo(201);
            assertThat(response.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
            assertThat(response.headers().firstValue("X-Trace-Id")).isPresent();
            var header = response.headers().firstValue("set-cookie").orElseThrow();
            assertThat(header.contains("HttpOnly") && header.contains("SameSite=Lax") && !header.contains("Domain=")).isTrue();
            cookie = header.split(";", 2)[0];
            var data = json.readTree(response.body());
            csrf = data.get("csrfToken").asString();
            account = data.get("accounts").get(0).get("id").asString();
            beneficiary = data.get("accounts").get(1).get("id").asString();
            assertThat(data.get("accounts").size()).isEqualTo(2);
            assertThat(data.get("accounts").get(0).get("postedKobo").asLong()).isEqualTo(10_000_000);
            assertThat(data.get("accounts").get(1).get("availableKobo").asLong()).isEqualTo(3_000_000);
            assertThat(response.body().contains(cookie.split("=",2)[1])).isFalse();
        }
    }

    Wallet open() throws Exception { return new Wallet(call("sessions", null, null, origin()), json); }

}
