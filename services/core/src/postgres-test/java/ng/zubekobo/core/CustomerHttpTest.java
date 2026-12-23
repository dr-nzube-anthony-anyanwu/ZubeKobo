package ng.zubekobo.core;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.time.Duration;
import java.util.UUID;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

/** Registered customer flows over real HTTP, as the non-superuser runtime login. */
@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"zubekobo.sessions.enabled=true", "zubekobo.customers.enabled=true",
                "spring.jpa.hibernate.ddl-auto=none", "spring.jpa.open-in-view=false"})
@DirtiesContext
abstract class CustomerHttpTest {
    @Container static final PostgreSQLContainer db = TestDatabase.create();
    static final String RUNTIME_PASSWORD = UUID.randomUUID().toString();
    @LocalServerPort int port;
    final HttpClient client = HttpClient.newHttpClient();
    final JsonMapper json = JsonMapper.builder().build();

    @DynamicPropertySource
    static void configure(DynamicPropertyRegistry props) throws Exception {
        TestDatabase.provisionRuntime(db);
        try (var admin = db.createConnection(""); var sql = admin.createStatement()) {
            sql.execute("ALTER ROLE zk_runtime LOGIN PASSWORD '" + RUNTIME_PASSWORD + "'");
        }
        RegisteredProvisioning.apply(db.getJdbcUrl(), db.getUsername(), db.getPassword(), Path.of("../../infra"));
        props.add("spring.datasource.url", db::getJdbcUrl);
        props.add("spring.datasource.username", () -> "zk_runtime");
        props.add("spring.datasource.password", () -> RUNTIME_PASSWORD);
        props.add("spring.flyway.url", db::getJdbcUrl);
        props.add("spring.flyway.user", db::getUsername);
        props.add("spring.flyway.password", db::getPassword);
    }

    String origin() { return "http://127.0.0.1:" + port; }

    HttpResponse<String> get(String path, String cookie) throws Exception {
        var request = HttpRequest.newBuilder(URI.create(origin() + path)).timeout(Duration.ofSeconds(30));
        if (cookie != null) request.header("Cookie", cookie);
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    HttpResponse<String> post(String path, Session session, String body, String key) throws Exception {
        var request = HttpRequest.newBuilder(URI.create(origin() + path)).timeout(Duration.ofSeconds(30))
                .header("Origin", origin());
        if (session != null) request.header("Cookie", session.cookie()).header("X-CSRF-Token", session.csrf());
        if (key != null) request.header("Idempotency-Key", key);
        if (body == null) {
            request.POST(HttpRequest.BodyPublishers.noBody());
        } else {
            request.header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body));
        }
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    JsonNode read(HttpResponse<String> response) { return json.readTree(response.body()); }

    static void admin(String... statements) throws Exception {
        try (var c = DriverManager.getConnection(db.getJdbcUrl(), db.getUsername(), db.getPassword());
             var sql = c.createStatement()) {
            for (String statement : statements) sql.execute(statement);
        }
    }

    static long adminLong(String query) throws Exception {
        try (var c = DriverManager.getConnection(db.getJdbcUrl(), db.getUsername(), db.getPassword());
             var rows = c.createStatement().executeQuery(query)) {
            rows.next();
            return rows.getLong(1);
        }
    }

    record Session(String cookie, String csrf) {}

    private static String cookie(HttpResponse<String> response, String name) {
        for (String header : response.headers().allValues("set-cookie")) {
            if (header.startsWith(name + "=")) return header.split(";", 2)[0];
        }
        throw new AssertionError("Missing cookie " + name);
    }

    private HttpResponse<String> withProof(String path, String body) throws Exception {
        var issued = post("/api/v1/customer/preauth", null, null, null);
        assertThat(issued.statusCode()).isEqualTo(201);
        String binding = cookie(issued, "zk-preauth");
        var request = HttpRequest.newBuilder(URI.create(origin() + path)).timeout(Duration.ofSeconds(30))
                .header("Origin", origin()).header("Cookie", binding)
                .header("X-CSRF-Token", read(issued).get("csrfToken").asString())
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body));
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    final java.util.Map<String, String> passwords = new java.util.concurrent.ConcurrentHashMap<>();

    /** Creates a fictional customer and signs in. Clears the shared 127.0.0.1 budgets first. */
    Session customer(String username, String display) throws Exception {
        admin("DELETE FROM throttle.signup_slot", "DELETE FROM throttle.slot");
        String password = "river lantern copper " + UUID.randomUUID().toString().substring(0, 8);
        passwords.put(username, password);
        var registered = withProof("/api/v1/customer/registrations", json.writeValueAsString(json.createObjectNode()
                .put("requestId", UUID.randomUUID().toString()).put("username", username)
                .put("displayName", display).put("password", password).put("simulationAccepted", true)));
        assertThat(registered.statusCode()).isEqualTo(202);
        return signIn(username, password);
    }

    Session signIn(String username, String password) throws Exception {
        admin("DELETE FROM throttle.slot");
        var login = withProof("/api/v1/customer/login",
                json.writeValueAsString(json.createObjectNode().put("username", username).put("password", password)));
        assertThat(login.statusCode()).isEqualTo(200);
        return new Session(cookie(login, "zk_customer"), read(login).get("csrfToken").asString());
    }

    JsonNode me(Session session) throws Exception {
        var response = get("/api/v1/customer/me", session.cookie());
        assertThat(response.statusCode()).isEqualTo(200);
        return read(response);
    }

    long balance(Session session) throws Exception { return me(session).get("wallet").get("postedKobo").asLong(); }

    String reference(Session session) throws Exception { return me(session).get("wallet").get("reference").asString(); }
}
