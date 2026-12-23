package ng.zubekobo.core;

import java.sql.SQLException;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class SessionTests extends CoreHttpTest {
    @Test
    void commandStaysClosedToAnonymousAndDemoRequests() throws Exception {
        var demo = open();
        for (String path : List.of("/command", "/api/v1/command/overview", "/api/v1/command/activity")) {
            for (boolean withDemo : List.of(false, true)) {
                var request = java.net.http.HttpRequest.newBuilder(java.net.URI.create(origin() + path))
                        .timeout(java.time.Duration.ofSeconds(10));
                if (withDemo) request.header("Cookie", demo.cookie);
                var response = client.send(request.build(), java.net.http.HttpResponse.BodyHandlers.discarding());
                assertThat(response.statusCode()).as(path).isEqualTo(403);
                assertThat(response.headers().firstValue("Set-Cookie").isEmpty()).isTrue();
            }
        }
    }

    @Test
    void walletResumesOnlyTheActiveSessionWithoutExtendingIt() throws Exception {
        for (String asset : List.of("wallet.html", "wallet.js", "wallet.css")) {
            var response = client.send(java.net.http.HttpRequest.newBuilder(
                    java.net.URI.create(origin() + "/" + asset)).build(), java.net.http.HttpResponse.BodyHandlers.discarding());
            assertThat(response.statusCode()).as(asset).isEqualTo(200);
            assertThat(response.headers().firstValue("Content-Security-Policy").orElse(""))
                    .contains("frame-ancestors 'none'", "connect-src 'self'");
            assertThat(response.headers().firstValue("Set-Cookie")).isEmpty();
        }
        String path = "sessions/current";
        assertThat(call(path, null, null, null).statusCode()).isEqualTo(401);
        var created = call("sessions", null, null, origin());
        var a = new Wallet(created, json);
        var resumed = call(path, a.cookie, null, null);
        assertThat(resumed.statusCode()).isEqualTo(200);
        assertThat(resumed.headers().firstValue("Cache-Control").orElse("")).contains("no-store");
        assertThat(resumed.headers().firstValue("Set-Cookie")).isEmpty();
        // Compare as a boolean to keep session proofs out of failure output.
        assertThat(json.readTree(created.body()).equals(json.readTree(resumed.body()))).isTrue();
        assertThat(call("sessions/reset", a.cookie, a.csrf, origin()).statusCode()).isEqualTo(201);
        assertThat(call(path, a.cookie, null, null).statusCode()).isEqualTo(401);
    }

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
            assertThat(call("sessions/current", a.cookie, null, null).statusCode()).isEqualTo(401);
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
