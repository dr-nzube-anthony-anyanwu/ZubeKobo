package ng.zubekobo.core;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.concurrent.CompletableFuture;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class IdentityBoundaryTests {
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void purgeIsIsolatedFromDurableIdentity(boolean populatedV5) throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            var demo = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                    .cleanDisabled(true).load();
            if (populatedV5) demo.migrate();
            try (var connection = db.createConnection(""); var sql = connection.createStatement();
                 var core = new ProviderRecoveryTests.Core(db)) {
                var held = populatedV5 ? core.reserve() : null;
                if (populatedV5) {
                    core.worker(request -> CompletableFuture.failedFuture(new IOException()))
                            .dispatch(held.wallet().capability(), held.wallet().details().csrfToken(),
                                    held.id(), ProviderSigner.Scenario.DELAYED_SUCCESS);
                    core.verifyHeld(held);
                    checkDemo(sql);
                }
                sql.execute(Files.readString(Path.of("../../infra/identity-roles.sql")));
                var identity = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                        .initSql("SET ROLE zk_identity_owner").defaultSchema("identity").createSchemas(false)
                        .locations("classpath:db/identity").cleanDisabled(true).load();
                assertThat(identity.migrate().migrationsExecuted).isEqualTo(7); // V1–V7 (V7: app devices, M8.3)
                identity.validate();
                assertThat(identity.migrate().migrationsExecuted).isZero();
                if (!populatedV5) demo.migrate();
                demo.validate();
                exerciseCleanup(sql);
                if (populatedV5) {
                    checkDemo(sql);
                    core.verifyHeld(held);
                }
            }
        }
    }

    private static void checkDemo(Statement sql) throws SQLException {
        count(sql, "SELECT count(*) FROM demo_session", 1);
        count(sql, "SELECT count(*) FROM hold", 1);
        count(sql, "SELECT count(*) FROM provider_attempt", 1);
        count(sql, "SELECT count(*) FROM provider_observation", 1);
        count(sql, "SELECT count(*) FROM ledger_issue", 0);
    }

    private static void exerciseCleanup(Statement sql) throws SQLException {
        sql.execute("""
                INSERT INTO public.demo_session(id,token_hash,created_at,expires_at)
                VALUES(gen_random_uuid(),sha256(uuid_send(gen_random_uuid())),
                       now()-interval '1 hour',now()-interval '30 minutes')
                """);
        sql.execute("SET ROLE zk_identity_owner");
        sql.execute("SELECT identity.create_profile(gen_random_uuid(),'sky_42','Blue Kite')");
        sql.execute("""
                INSERT INTO identity.login_session(customer_id,token_hash,issued_at,idle_until,absolute_until)
                SELECT id,sha256(uuid_send(gen_random_uuid())),now()-age,
                       now()-age+interval '30 minutes',now()-age+interval '12 hours'
                FROM identity.customer CROSS JOIN (VALUES(interval '1 hour'),(interval '0')) AS ages(age)
                """);
        count(sql, "SELECT count(*) FROM identity.login_session", 2);
        sql.execute("SET ROLE zk_runtime");
        denied(sql, "SELECT * FROM identity.customer");
        denied(sql, "SELECT identity.purge_expired_logins()");
        count(sql, "SELECT public.purge_expired_sessions()", 1);
        count(sql, "SELECT count(*) FROM public.demo_session WHERE expires_at <= now()", 0);
        sql.execute("SET ROLE zk_login_cleanup");
        denied(sql, "DELETE FROM identity.customer");
        denied(sql, "DELETE FROM identity.login_session");
        denied(sql, "SELECT * FROM identity.login_session");
        denied(sql, "SELECT public.purge_expired_sessions()");
        count(sql, "SELECT identity.purge_expired_logins()", 1);
        count(sql, "SELECT identity.purge_expired_logins()", 0);
        sql.execute("SET ROLE zk_identity_owner");
        count(sql, "SELECT count(*) FROM identity.customer", 1);
        count(sql, "SELECT count(*) FROM identity.login_session", 1);
        count(sql, """
                SELECT count(*) FROM identity.login_session l JOIN identity.customer c ON c.id=l.customer_id
                WHERE l.idle_until>now() AND l.absolute_until>now() AND l.revoked_at IS NULL
                """, 1);
        // Once the last login expires, the customer must still exist.
        sql.execute("""
                UPDATE identity.login_session SET issued_at=now()-interval '1 hour',
                    idle_until=now(), absolute_until=now()+interval '11 hours'
                """);
        sql.execute("""
                INSERT INTO identity.login_session(customer_id,token_hash,issued_at,idle_until,absolute_until)
                SELECT id,sha256(uuid_send(gen_random_uuid())),now()-interval '1 hour',now(),now()
                FROM identity.customer CROSS JOIN generate_series(1,100)
                """);
        sql.execute("SET ROLE zk_login_cleanup");
        count(sql, "SELECT identity.purge_expired_logins()", 100);
        count(sql, "SELECT identity.purge_expired_logins()", 1);
        sql.execute("SET ROLE zk_identity_owner");
        count(sql, "SELECT count(*) FROM identity.login_session", 0);
        count(sql, "SELECT count(*) FROM identity.customer", 1);
        count(sql, "SELECT count(*) FROM identity.customer_profile WHERE username='sky_42'", 1);
        sql.execute("RESET ROLE");
    }

    private static void denied(Statement sql, String query) {
        assertThat(assertThrows(SQLException.class, () -> sql.execute(query)).getSQLState()).isEqualTo("42501");
    }

    private static void count(Statement sql, String query, int expected) throws SQLException {
        try (var rows = sql.executeQuery(query)) {
            assertThat(rows.next()).isTrue();
            assertThat(rows.getInt(1)).isEqualTo(expected);
        }
    }
}
