package ng.zubekobo.core;

import java.net.URI;
import java.net.http.*;
import java.sql.SQLException;
import java.time.Duration;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.List;
import org.springframework.beans.factory.annotation.Autowired;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.json.JsonMapper;
import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

@Testcontainers
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"zubekobo.sessions.enabled=true", "spring.jpa.hibernate.ddl-auto=none",
                "spring.jpa.open-in-view=false", "spring.datasource.hikari.connection-init-sql=SET ROLE zk_runtime"})
class SessionTests {
    @Container static final PostgreSQLContainer db = TestDatabase.create();
    @LocalServerPort int port;
    @Autowired SessionStore sessions;
    private final HttpClient client = HttpClient.newHttpClient();
    private final JsonMapper json = JsonMapper.builder().build();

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
        if (path.startsWith("sessions")) req.POST(HttpRequest.BodyPublishers.noBody());
        return client.send(req.build(), HttpResponse.BodyHandlers.ofString());
    }

    static class Wallet {
        final String cookie, csrf, account;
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
            assertThat(data.get("accounts").size()).isEqualTo(2);
            assertThat(data.get("accounts").get(0).get("postedKobo").asLong()).isEqualTo(10_000_000);
            assertThat(data.get("accounts").get(1).get("availableKobo").asLong()).isEqualTo(3_000_000);
            assertThat(response.body().contains(cookie.split("=",2)[1])).isFalse();
        }
    }

    Wallet open() throws Exception { return new Wallet(call("sessions", null, null, origin()), json); }

    @Test
    void deniesInvalidWritesAndMissingCredentials() throws Exception {
        assertThat(call("sessions", null, null, null).statusCode()).isEqualTo(403);
        assertThat(call("sessions", null, null, "https://invalid.example").statusCode()).isEqualTo(403);
        assertThat(call("sessions?owner=Emeka", null, null, origin()).statusCode()).isEqualTo(400);
        assertThat(call("accounts", null, null, null).statusCode()).isEqualTo(401);
        var a = open();
        assertThat(call("sessions/reset", a.cookie, null, origin()).statusCode()).isEqualTo(403);
        assertThat(call("sessions/reset", a.cookie, a.csrf, "https://invalid.example").statusCode()).isEqualTo(403);
        assertThat(call("accounts", a.cookie, null, null).statusCode()).isEqualTo(200);
    }

    @Test
    void databaseRejectsUnpairedOrForeignEntriesAndRuntimeEdits() throws Exception {
        var a = open();
        var b = open();
        try (var connection = db.createConnection(""); var sql = connection.createStatement()) {
            sql.execute("SET ROLE zk_runtime");
            var denied = assertThrows(SQLException.class, () -> sql.execute("UPDATE entry SET delta_kobo=1 WHERE false"));
            assertThat(denied.getSQLState()).isEqualTo("42501");
            connection.setAutoCommit(false);
            for (boolean foreign : List.of(false, true)) {
                UUID journal = UUID.randomUUID();
                try (var add = connection.prepareStatement("""
                        INSERT INTO journal (session_id,id,seed_ref)
                        SELECT session_id,?, 'test' FROM account WHERE id=?
                        """)) {
                    add.setObject(1, journal);
                    add.setObject(2, UUID.fromString(a.account));
                    assertThat(add.executeUpdate()).isOne();
                }
                if (foreign) {
                    try (var add = connection.prepareStatement("""
                            INSERT INTO entry (session_id,journal_id,line_no,account_id,delta_kobo)
                            SELECT session_id, id, 1, ?::uuid, 1 FROM journal WHERE id=?
                            UNION ALL
                            SELECT session_id, id, 2, ?::uuid, -1 FROM journal WHERE id=?
                            """)) {
                        add.setObject(1, UUID.fromString(a.account));
                        add.setObject(2, journal);
                        add.setObject(3, UUID.fromString(b.account));
                        add.setObject(4, journal);
                        assertThat(add.executeUpdate()).isEqualTo(2);
                    }
                }
                var rejected = assertThrows(SQLException.class, connection::commit);
                assertThat(rejected.getSQLState()).isEqualTo(foreign ? "23503" : "23514");
                connection.rollback();
            }
        }
    }

    @Test
    void onlyOneConcurrentResetCommits() throws Exception {
        var a = open();
        Callable<Integer> reset = () -> call("sessions/reset", a.cookie, a.csrf, origin()).statusCode();
        try (var pool = Executors.newFixedThreadPool(2)) {
            var replies = pool.invokeAll(List.of(reset, reset));
            assertThat(List.of(replies.getFirst().get(), replies.getLast().get())).containsExactlyInAnyOrder(201, 401);
        }
    }

    @Test
    void expiresAndPurgesWholeSessionOnly() throws Exception {
        var a = open();
        var b = open();
        try (var connection = db.createConnection(""); var sql = connection.createStatement()) {
            var id = UUID.fromString(a.account);
            UUID session;
            try (var query = connection.prepareStatement("""
                    SELECT s.id, s.token_hash, extract(epoch from expires_at-created_at)
                    FROM demo_session s JOIN account a ON s.id=a.session_id WHERE a.id=?
                    """)) {
                query.setObject(1, id);
                try (var rs = query.executeQuery()) {
                    assertThat(rs.next()).isTrue();
                    session = rs.getObject(1, UUID.class);
                    assertThat(java.security.MessageDigest.isEqual(rs.getBytes(2),
                            SessionStore.digest(a.cookie.split("=",2)[1]))).isTrue();
                    assertThat(rs.getInt(3)).isEqualTo(1800);
                }
            }
            try (var lines = sql.executeQuery("SELECT count(*),sum(delta_kobo) FROM entry WHERE session_id='" + session + "'")) {
                lines.next();
                assertThat(lines.getInt(1)).isEqualTo(4);
                assertThat(lines.getLong(2)).isZero();
            }
            // Change only the test fixture. The application always uses PostgreSQL time.
            try (var expire = connection.prepareStatement("""
                    UPDATE demo_session SET created_at=now()-interval '30 minutes', expires_at=now() WHERE id=?
                    """)) {
                expire.setObject(1, session);
                assertThat(expire.executeUpdate()).isOne();
            }
            assertThat(call("accounts", a.cookie, null, null).statusCode()).isEqualTo(401);
            assertThat(call("sessions/reset", a.cookie, a.csrf, origin()).statusCode()).isEqualTo(401);
            sessions.cleanup();
            for (String table : List.of("entry", "journal", "account", "demo_session")) {
                String column = table.equals("demo_session") ? "id" : "session_id";
                try (var check = connection.prepareStatement("SELECT 1 FROM " + table + " WHERE " + column + "=?")) {
                    check.setObject(1, session);
                    assertThat(check.executeQuery().next()).as(table).isFalse();
                }
            }
        }
        assertThat(call("accounts/" + b.account, b.cookie, null, null).statusCode()).isEqualTo(200);
    }

    @Test
    void isolatesAccountsAndRevokesOldCookie() throws Exception {
        var a = open();
        var b = open();
        String path = "accounts/" + a.account;
        assertThat(call(path, a.cookie, null, null).statusCode()).isEqualTo(200);
        var foreign = call(path, b.cookie, null, null);
        assertThat(foreign.statusCode()).isEqualTo(404);
        assertThat(foreign.body().contains(a.account)).isFalse();
        assertThat(call("sessions/reset", a.cookie, b.csrf, origin()).statusCode()).isEqualTo(403);
        var fresh = new Wallet(call("sessions/reset", a.cookie, a.csrf, origin()), json);
        assertThat(call("accounts", a.cookie, null, null).statusCode()).isEqualTo(401);
        assertThat(call(path, fresh.cookie, null, null).statusCode()).isEqualTo(404);
        assertThat(call("accounts", b.cookie, null, null).statusCode()).isEqualTo(200);
    }
}
