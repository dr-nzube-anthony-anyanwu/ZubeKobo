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
        props.add("zubekobo.security.pin-pepper", () -> PEPPER);
    }

    // Phase I: every test customer gets this invented PIN, and money requests carry it unless a test
    // sends the request raw to prove the refusal.
    static final String PEPPER = java.util.Base64.getEncoder().encodeToString(new java.security.SecureRandom().generateSeed(32));
    static final String PIN = "284716";
    private static final java.util.regex.Pattern PROTECTED = java.util.regex.Pattern.compile(
            ".*/customer/(transfer-intents/[^/]+/confirm|bill-intents/[^/]+/confirm|savings/[^/]+/(deposits|withdrawals)"
            + "|loan-quotes/[^/]+/accept|loans/[^/]+/repayments|beneficiaries)$");

    String withPin(String path, String body) {
        if (!PROTECTED.matcher(path).matches()) return body;
        if (body == null) return "{\"pin\":\"" + PIN + "\"}";
        if (body.contains("\"pin\"") || body.contains("\"passkey\"") || !body.startsWith("{")) return body;
        return "{\"pin\":\"" + PIN + "\"," + body.substring(1);
    }

    String origin() { return "http://127.0.0.1:" + port; }

    HttpResponse<String> get(String path, String cookie) throws Exception {
        var request = HttpRequest.newBuilder(URI.create(origin() + path)).timeout(Duration.ofSeconds(30));
        if (cookie != null) request.header("Cookie", cookie);
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    HttpResponse<String> post(String path, Session session, String body, String key) throws Exception {
        return raw(path, session, withPin(path, body), key);
    }

    /** A request exactly as given: no PIN is added. */
    HttpResponse<String> raw(String path, Session session, String body, String key) throws Exception {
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
        return withProof(path, body, null);
    }

    private HttpResponse<String> withProof(String path, String body, String userAgent) throws Exception {
        var issued = post("/api/v1/customer/preauth", null, null, null);
        assertThat(issued.statusCode()).isEqualTo(201);
        String binding = cookie(issued, "zk-preauth");
        var request = HttpRequest.newBuilder(URI.create(origin() + path)).timeout(Duration.ofSeconds(30))
                .header("Origin", origin()).header("Cookie", binding);
        if (userAgent != null) request.header("User-Agent", userAgent);
        request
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
        var session = signIn(username, password);
        setUpPin(session, password, PIN);
        return session;
    }

    /** A customer with no PIN yet, for the Phase I set-up tests. */
    Session customerWithoutPin(String username, String display) throws Exception {
        admin("DELETE FROM throttle.signup_slot", "DELETE FROM throttle.slot");
        String password = "river lantern copper " + UUID.randomUUID().toString().substring(0, 8);
        passwords.put(username, password);
        var registered = withProof("/api/v1/customer/registrations", json.writeValueAsString(json.createObjectNode()
                .put("requestId", UUID.randomUUID().toString()).put("username", username)
                .put("displayName", display).put("password", password).put("simulationAccepted", true)));
        assertThat(registered.statusCode()).isEqualTo(202);
        return signIn(username, password);
    }

    void reauth(Session session, String password) throws Exception {
        admin("DELETE FROM throttle.slot");
        var r = raw("/api/v1/customer/security/reauth", session, "{\"password\":\"" + password + "\"}", null);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(200);
    }

    void setUpPin(Session session, String password, String pin) throws Exception {
        reauth(session, password);
        var r = raw("/api/v1/customer/security/pin", session, "{\"pin\":\"" + pin + "\"}", null);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
    }

    Session signIn(String username, String password) throws Exception {
        return signIn(username, password, null);
    }

    /** M4: signing in from another browser gives the session a different device label (Shield's new device). */
    Session signIn(String username, String password, String userAgent) throws Exception {
        admin("DELETE FROM throttle.slot");
        var login = withProof("/api/v1/customer/login",
                json.writeValueAsString(json.createObjectNode().put("username", username).put("password", password)),
                userAgent);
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

    static final String PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";

    static void setTier(String username, String tier) throws Exception {
        admin("UPDATE verify.customer_tier SET tier='" + tier + "' WHERE customer_id=(SELECT customer_id FROM "
                + "identity.customer_profile WHERE username='" + username + "')");
    }

    String accountNumber(Session s) throws Exception { return me(s).get("wallet").get("accountNumber").asString(); }

    long available(Session s) throws Exception { return me(s).get("wallet").get("availableKobo").asLong(); }

    /** Review then confirm (with the PIN) a transfer by account number; returns the confirmation reply. */
    HttpResponse<String> send(Session from, String toNumber, long kobo, String key) throws Exception {
        return confirmTransfer(from, reviewTransfer(from, toNumber, kobo), key == null ? UUID.randomUUID().toString() : key);
    }

    String reviewTransfer(Session from, String toNumber, long kobo) throws Exception {
        var r = post("/api/v1/customer/transfer-intents", from,
                "{\"recipientAccountNumber\":\"" + toNumber + "\",\"amountKobo\":" + kobo + "}", null);
        assertThat(r.statusCode()).as(r.body()).isEqualTo(201);
        return read(r).get("intentId").asString();
    }

    HttpResponse<String> confirmTransfer(Session from, String intent, String key) throws Exception {
        return post("/api/v1/customer/transfer-intents/" + intent + "/confirm", from, null, key);
    }
}
