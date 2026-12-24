package ng.zubekobo.core;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.Test;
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

/** Phase A over real HTTP. The app connects as the non-superuser runtime login, as it does locally. */
@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"zubekobo.sessions.enabled=true", "zubekobo.customers.enabled=true",
                "spring.jpa.hibernate.ddl-auto=none", "spring.jpa.open-in-view=false"})
@DirtiesContext
class CustomerAccountsHttpTests {
    @Container static final PostgreSQLContainer db = TestDatabase.create();
    private static final String RUNTIME_PASSWORD = UUID.randomUUID().toString();
    private static RegisteredProvisioning.Report first, second;
    @LocalServerPort int port;
    private final HttpClient client = HttpClient.newHttpClient();
    private final JsonMapper json = JsonMapper.builder().build();
    private final String password = "river lantern copper " + UUID.randomUUID().toString().substring(0, 8);

    @DynamicPropertySource
    static void configure(DynamicPropertyRegistry props) throws Exception {
        TestDatabase.provisionRuntime(db);
        try (var admin = db.createConnection(""); var sql = admin.createStatement()) {
            sql.execute("ALTER ROLE zk_runtime LOGIN PASSWORD '" + RUNTIME_PASSWORD + "'");
        }
        var infra = Path.of("../../infra");
        first = RegisteredProvisioning.apply(db.getJdbcUrl(), db.getUsername(), db.getPassword(), infra);
        second = RegisteredProvisioning.apply(db.getJdbcUrl(), db.getUsername(), db.getPassword(), infra);
        props.add("spring.datasource.url", db::getJdbcUrl);
        props.add("spring.datasource.username", () -> "zk_runtime");
        props.add("spring.datasource.password", () -> RUNTIME_PASSWORD);
        props.add("spring.flyway.url", db::getJdbcUrl);
        props.add("spring.flyway.user", db::getUsername);
        props.add("spring.flyway.password", db::getPassword);
    }

    // ---- small HTTP helpers -------------------------------------------------------------

    private String origin() { return "http://127.0.0.1:" + port; }

    private HttpResponse<String> get(String path, String cookie) throws Exception {
        var request = HttpRequest.newBuilder(URI.create(origin() + path)).timeout(Duration.ofSeconds(20));
        if (cookie != null) request.header("Cookie", cookie);
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private HttpResponse<String> post(String path, String cookie, String csrf, String origin, String body)
            throws Exception {
        var request = HttpRequest.newBuilder(URI.create(origin() + path)).timeout(Duration.ofSeconds(30));
        if (cookie != null) request.header("Cookie", cookie);
        if (csrf != null) request.header("X-CSRF-Token", csrf);
        if (origin != null) request.header("Origin", origin);
        if (body == null) {
            request.POST(HttpRequest.BodyPublishers.noBody());
        } else {
            request.header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(body));
        }
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private JsonNode read(HttpResponse<String> response) { return json.readTree(response.body()); }

    private static String cookie(HttpResponse<String> response, String name) {
        for (String header : response.headers().allValues("set-cookie")) {
            if (header.startsWith(name + "=")) {
                assertThat(header).contains("HttpOnly").contains("SameSite=Strict").doesNotContain("Domain=");
                return header.split(";", 2)[0];
            }
        }
        throw new AssertionError("Missing cookie " + name);
    }

    private record PreAuth(String cookie, String proof) {}

    private PreAuth preAuth() throws Exception {
        var response = post("/api/v1/customer/preauth", null, null, origin(), null);
        assertThat(response.statusCode()).isEqualTo(201);
        assertThat(response.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
        return new PreAuth(cookie(response, "zk-preauth"), read(response).get("csrfToken").asString());
    }

    // Every call comes from 127.0.0.1, so tests that are not about limits start from empty budgets.
    private static void clearLimits() throws Exception {
        try (var c = DriverManager.getConnection(db.getJdbcUrl(), db.getUsername(), db.getPassword());
             var sql = c.createStatement()) {
            sql.execute("DELETE FROM throttle.signup_slot");
            sql.execute("DELETE FROM throttle.slot");
        }
    }

    private HttpResponse<String> register(String username, String display, String secret, boolean accepted,
                                          UUID key) throws Exception {
        clearLimits();
        return registerWithinLimits(username, display, secret, accepted, key);
    }

    private HttpResponse<String> registerWithinLimits(String username, String display, String secret,
                                                      boolean accepted, UUID key) throws Exception {
        var context = preAuth();
        String body = json.writeValueAsString(json.createObjectNode().put("requestId", key.toString())
                .put("username", username).put("displayName", display).put("password", secret)
                .put("simulationAccepted", accepted));
        return post("/api/v1/customer/registrations", context.cookie(), context.proof(), origin(), body);
    }

    private HttpResponse<String> login(String username, String secret) throws Exception {
        clearLimits();
        var context = preAuth();
        String body = json.writeValueAsString(json.createObjectNode().put("username", username).put("password", secret));
        return post("/api/v1/customer/login", context.cookie(), context.proof(), origin(), body);
    }

    private record Session(String cookie, String csrf) {}

    private Session signIn(String username, String secret) throws Exception {
        var response = login(username, secret);
        assertThat(response.statusCode()).isEqualTo(200);
        String session = cookie(response, "zk_customer");
        assertThat(response.body()).doesNotContain(session.split("=", 2)[1]);
        return new Session(session, read(response).get("csrfToken").asString());
    }

    private int customers() throws Exception {
        try (var c = DriverManager.getConnection(db.getJdbcUrl(), db.getUsername(), db.getPassword());
             var rows = c.createStatement().executeQuery("SELECT count(*) FROM identity.customer")) {
            rows.next();
            return rows.getInt(1);
        }
    }

    // ---- tests ---------------------------------------------------------------------------

    @Test
    void provisioningIsRepeatable() {
        assertThat(first.migrationsApplied()).isGreaterThanOrEqualTo(14);
        assertThat(second.migrationsApplied()).isZero();
        assertThat(second.scriptsRun()).isLessThan(first.scriptsRun());
    }

    @Test
    void welcomePageIsServedWithAStrictContentPolicy() throws Exception {
        var page = get("/", null);
        assertThat(page.statusCode()).isEqualTo(200);
        assertThat(page.body()).contains("Create account").contains("Log in").contains("Try demo");
        assertThat(page.headers().firstValue("Content-Security-Policy").orElse(""))
                .contains("default-src 'none'").contains("frame-ancestors 'none'");
        for (String asset : new String[]{"/account.css", "/account.js"}) {
            assertThat(get(asset, null).statusCode()).as(asset).isEqualTo(200);
        }
        assertThat(get("/wallet.html", null).statusCode()).isEqualTo(200);
        // The same page stays reachable at /classic after the new pages take over "/" (M5 switch).
        var classic = get("/classic", null);
        assertThat(classic.statusCode()).isEqualTo(200);
        assertThat(classic.body()).isEqualTo(page.body());
        assertThat(classic.headers().firstValue("Content-Type").orElse("")).startsWith("text/html");
        assertThat(classic.headers().firstValue("Content-Security-Policy").orElse(""))
                .isEqualTo(page.headers().firstValue("Content-Security-Policy").orElse(""));
    }

    @Test
    void createLogOutAndReturnToTheSameWallet() throws Exception {
        assertThat(register("ada_obi", "Ada Obi", password, true, UUID.randomUUID()).statusCode()).isEqualTo(202);

        // Case and outer whitespace normalize. The page receives the wallet, never the session token.
        var session = signIn("  ADA_OBI ", password);
        var me = get("/api/v1/customer/me", session.cookie());
        assertThat(me.statusCode()).isEqualTo(200);
        var profile = read(me);
        assertThat(profile.get("displayName").asString()).isEqualTo("Ada Obi");
        assertThat(profile.get("username").asString()).isEqualTo("ada_obi");
        assertThat(profile.get("csrfToken").asString()).isEqualTo(session.csrf());
        var wallet = profile.get("wallet");
        String reference = wallet.get("reference").asString();
        assertThat(reference).matches("ZK-[0-9A-F]{32}");
        assertThat(wallet.get("currency").asString()).isEqualTo("NGN");
        assertThat(wallet.get("postedKobo").asLong()).isEqualTo(10_000_000);
        assertThat(wallet.get("availableKobo").asLong()).isEqualTo(10_000_000);

        // Explicit activity renews. It needs the session-bound proof and the exact origin.
        assertThat(post("/api/v1/customer/activity", session.cookie(), session.csrf(), origin(), null).statusCode())
                .isEqualTo(200);
        assertThat(post("/api/v1/customer/activity", session.cookie(), null, origin(), null).statusCode())
                .isEqualTo(403);
        assertThat(post("/api/v1/customer/activity", session.cookie(), session.csrf(), "http://evil.example", null)
                .statusCode()).isEqualTo(403);

        // Logout without proof is refused and changes nothing.
        assertThat(post("/api/v1/customer/logout", session.cookie(), null, origin(), null).statusCode()).isEqualTo(403);
        assertThat(get("/api/v1/customer/me", session.cookie()).statusCode()).isEqualTo(200);
        var out = post("/api/v1/customer/logout", session.cookie(), session.csrf(), origin(), null);
        assertThat(out.statusCode()).isEqualTo(204);
        assertThat(String.join(";", out.headers().allValues("set-cookie"))).contains("zk_customer=").contains("Max-Age=0");
        assertThat(get("/api/v1/customer/me", session.cookie()).statusCode()).isEqualTo(401);

        // Return visit: the same wallet, balance and reference survive logout.
        var back = signIn("ada_obi", password);
        var again = read(get("/api/v1/customer/me", back.cookie()));
        assertThat(again.get("wallet").get("reference").asString()).isEqualTo(reference);
        assertThat(again.get("wallet").get("postedKobo").asLong()).isEqualTo(10_000_000);

        // A second device is independent. Logging one out leaves the other signed in.
        var phone = signIn("ada_obi", password);
        assertThat(post("/api/v1/customer/logout", back.cookie(), back.csrf(), origin(), null).statusCode()).isEqualTo(204);
        assertThat(get("/api/v1/customer/me", phone.cookie()).statusCode()).isEqualTo(200);
        assertThat(get("/api/v1/customer/me", back.cookie()).statusCode()).isEqualTo(401);
    }

    @Test
    void failuresAreGenericAndProofsAreSingleUse() throws Exception {
        assertThat(register("emeka_n", "Emeka N", password, true, UUID.randomUUID()).statusCode()).isEqualTo(202);
        var wrong = login("emeka_n", password + "x");
        var unknown = login("nobody_here", password);
        assertThat(wrong.statusCode()).isEqualTo(401);
        assertThat(unknown.statusCode()).isEqualTo(401);
        assertThat(read(wrong).get("code").asString()).isEqualTo("LOGIN_FAILED")
                .isEqualTo(read(unknown).get("code").asString());
        assertThat(wrong.headers().allValues("set-cookie")).noneMatch(h -> h.startsWith("zk_customer="));

        // A proof works once only, and only with its own cookie and the exact origin.
        var context = preAuth();
        String body = json.writeValueAsString(json.createObjectNode().put("username", "emeka_n").put("password", password));
        assertThat(post("/api/v1/customer/login", context.cookie(), context.proof(), "http://evil.example", body)
                .statusCode()).isEqualTo(403);
        var other = preAuth();
        assertThat(post("/api/v1/customer/login", other.cookie(), other.proof(), origin(), body).statusCode())
                .isEqualTo(200);
        assertThat(post("/api/v1/customer/login", other.cookie(), other.proof(), origin(), body).statusCode())
                .isEqualTo(403);
    }

    @Test
    void weakDuplicateAndInvalidSignupsCreateNothing() throws Exception {
        int before = customers();
        var weak = register("tolu_a", "Tolu A", "password-password-1", true, UUID.randomUUID());
        assertThat(weak.statusCode()).isEqualTo(422);
        assertThat(read(weak).get("code").asString()).isEqualTo("PASSWORD_REJECTED");
        assertThat(read(weak).get("reason").asString()).isEqualTo("COMMON");
        assertThat(customers()).isEqualTo(before);

        var refused = register("tolu_a", "Tolu A", password, false, UUID.randomUUID());
        assertThat(refused.statusCode()).isEqualTo(422);
        assertThat(read(refused).get("code").asString()).isEqualTo("INVALID_INPUT");
        assertThat(customers()).isEqualTo(before);

        assertThat(register("tolu_a", "Tolu A", password, true, UUID.randomUUID()).statusCode()).isEqualTo(202);
        // A taken username gets the same generic answer and no second customer.
        assertThat(register("TOLU_A", "Someone Else", password + "!", true, UUID.randomUUID()).statusCode())
                .isEqualTo(202);
        assertThat(customers()).isEqualTo(before + 1);
        assertThat(login("tolu_a", password + "!").statusCode()).isEqualTo(401);

        var context = preAuth();
        assertThat(post("/api/v1/customer/registrations", context.cookie(), context.proof(), origin(),
                "{\"requestId\":\"" + UUID.randomUUID() + "\",\"username\":\"x_y_z\",\"extra\":1}").statusCode())
                .isEqualTo(400);
    }

    @Test
    void sixthSignupFromOneAddressWaits() throws Exception {
        clearLimits();
        for (int i = 0; i < 5; i++) {
            // Refused input still uses a slot, because the budget is reserved before any other work.
            assertThat(registerWithinLimits("lim_" + i, "Limit " + i, password, false, UUID.randomUUID())
                    .statusCode()).isEqualTo(422);
        }
        var limited = registerWithinLimits("lim_9", "Limit Nine", password, true, UUID.randomUUID());
        assertThat(limited.statusCode()).isEqualTo(429);
        assertThat(read(limited).get("code").asString()).isEqualTo("RATE_LIMITED");
        int wait = Integer.parseInt(limited.headers().firstValue("Retry-After").orElseThrow());
        assertThat(wait).isBetween(3500, 3600);
        assertThat(read(limited).get("retryAfterSeconds").asInt()).isEqualTo(wait);
        clearLimits();
    }

    @Test
    void demoAndCustomerCredentialsNeverCross() throws Exception {
        assertThat(register("chi_e", "Chi E", password, true, UUID.randomUUID()).statusCode()).isEqualTo(202);
        var customer = signIn("chi_e", password);
        var demo = post("/api/v1/sessions", null, null, origin(), null);
        assertThat(demo.statusCode()).isEqualTo(201);
        String demoCookie = demo.headers().firstValue("set-cookie").orElseThrow().split(";", 2)[0];

        assertThat(get("/api/v1/customer/me", demoCookie).statusCode()).isEqualTo(401);
        String forged = "zk_customer=" + demoCookie.split("=", 2)[1];
        assertThat(get("/api/v1/customer/me", forged).statusCode()).isEqualTo(401);
        assertThat(get("/api/v1/accounts", customer.cookie()).statusCode()).isEqualTo(401);
        assertThat(get("/api/v1/customer/me", customer.cookie() + "; " + customer.cookie()).statusCode())
                .isEqualTo(401);
        assertThat(get("/api/v1/customer/unknown", customer.cookie()).statusCode()).isEqualTo(403);
    }
}
