package ng.zubekobo.core;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.testcontainers.postgresql.PostgreSQLContainer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class RegistrationTests {
    @Test
    void concurrentRegistrationCommitsEverythingOnceOrNothing() throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            try (var connection = db.createConnection(""); var sql = connection.createStatement()) {
                provision(db, sql);
                var key = UUID.randomUUID();
                var password = UUID.randomUUID().toString();
                try (var left = new Writer(db); var right = new Writer(db);
                     var pool = Executors.newFixedThreadPool(2)) {
                    assertThrows(IllegalArgumentException.class,
                            () -> left.service.register(key, "kite_01", "Blue Kite", password, false));
                    sql.execute("""
                            CREATE FUNCTION public.registration_fault() RETURNS trigger LANGUAGE plpgsql AS $$
                            BEGIN RAISE EXCEPTION 'injected failure' USING ERRCODE='P0098'; END $$;
                            """);
                    for (String table : new String[]{"finance.opening_entry", "registration.outbox"}) {
                        String condition = table.startsWith("finance") ? "WHEN (NEW.delta_kobo > 0)" : "";
                        sql.execute("CREATE TRIGGER fault BEFORE INSERT ON " + table + " FOR EACH ROW "
                                + condition + " EXECUTE FUNCTION public.registration_fault()");
                        var failure = assertThrows(DataAccessException.class,
                                () -> left.service.register(key, "kite_01", "Blue Kite", password, true));
                        assertThat(((SQLException) failure.getMostSpecificCause()).getSQLState()).isEqualTo("P0098");
                        verify(sql, 0);
                        count(sql, "registration.request", 0);
                        sql.execute("DROP TRIGGER fault ON " + table);
                    }

                    var start = new CyclicBarrier(2);
                    var one = pool.submit(() -> {
                        start.await(10, TimeUnit.SECONDS);
                        left.service.register(key, "  KITE_01 ", "Blue Kite", password, true);
                        return true;
                    });
                    var two = pool.submit(() -> {
                        start.await(10, TimeUnit.SECONDS);
                        right.service.register(UUID.randomUUID(), "kite_01", "Blue Kite", password, true);
                        return true;
                    });
                    assertThat(one.get(30, TimeUnit.SECONDS)).isTrue();
                    assertThat(two.get(30, TimeUnit.SECONDS)).isTrue();
                    verify(sql, 1);
                    var changed = UUID.randomUUID().toString();
                    right.service.register(key, "kite_01", "Blue Kite", changed, true);
                    left.service.register(key, "kite_02", "Red Kite", changed, true);
                    verify(sql, 1);
                    count(sql, "registration.request", 2);
                    try (var rows = sql.executeQuery("""
                            SELECT c.password_hash FROM identity.customer_credential c
                            JOIN identity.customer_profile p USING(customer_id) WHERE p.username='kite_01'
                            """)) {
                        assertThat(rows.next()).isTrue();
                        var stored = CustomerPassword.restore(rows.getString(1));
                        assertThat(stored.matches(password)).isTrue();
                        assertThat(stored.matches(changed)).isFalse();
                    }
                    // Two different usernames racing on one key must not both receive grants.
                    var shared = UUID.randomUUID();
                    var three = pool.submit(() -> {
                        start.await(10, TimeUnit.SECONDS);
                        left.service.register(shared, "kite_02", "Red Kite", changed, true);
                        return true;
                    });
                    var four = pool.submit(() -> {
                        start.await(10, TimeUnit.SECONDS);
                        right.service.register(shared, "kite_03", "Amber Kite", changed, true);
                        return true;
                    });
                    assertThat(three.get(30, TimeUnit.SECONDS)).isTrue();
                    assertThat(four.get(30, TimeUnit.SECONDS)).isTrue();
                    verify(sql, 2);
                    count(sql, "registration.request", 3);
                }
                sql.execute("SET ROLE zk_registration_writer");
                for (String action : new String[]{"SELECT * FROM identity.customer_credential",
                        "SELECT * FROM staff.principal", "DELETE FROM registration.audit",
                        "UPDATE registration.outbox SET event_id=gen_random_uuid()",
                        "SELECT * FROM registration.request", "DELETE FROM finance.opening_entry"}) {
                    assertThat(assertThrows(SQLException.class, () -> sql.execute(action)).getSQLState())
                            .isEqualTo("42501");
                }
            }
        }
    }

    static void provision(PostgreSQLContainer db, Statement sql) throws Exception {
        migrate(db, sql, "identity", 7); // V1–V7 (V7: app devices, M8.3)
        sql.execute(Files.readString(Path.of("../../infra/credential-roles.sql")));
        sql.execute(Files.readString(Path.of("../../infra/opening-role.sql")));
        migrate(db, sql, "finance", 5); // V1–V5 (V5: account numbers, phase H)
        migrate(db, sql, "staff", 4); // V1–V4 (V4: SECURITY_REVIEW, phase I)
        migrate(db, sql, "registration", 1);
    }

    private static void migrate(PostgreSQLContainer db, Statement sql, String schema, int expected) throws Exception {
        sql.execute(Files.readString(Path.of("../../infra/" + schema + "-roles.sql")));
        if (schema.equals("staff")) {
            sql.execute(Files.readString(Path.of("../../infra/staff-session-role.sql")));
            sql.execute(Files.readString(Path.of("../../infra/staff-auth-role.sql")));
        }
        var migrations = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                .initSql("SET ROLE zk_" + schema + "_owner").defaultSchema(schema).createSchemas(false)
                .locations("classpath:db/" + schema).cleanDisabled(true).load();
        assertThat(migrations.migrate().migrationsExecuted).isEqualTo(expected);
        migrations.validate();
        assertThat(migrations.migrate().migrationsExecuted).isZero();
    }

    static void verify(Statement sql, int expected) throws SQLException {
        for (String table : new String[]{"identity.customer", "identity.customer_profile",
                "identity.customer_credential", "finance.wallet_owner", "finance.wallet",
                "finance.opening_grant", "registration.audit", "registration.outbox"}) {
            count(sql, table, expected);
        }
        count(sql, "finance.account WHERE kind='CUSTOMER'", expected);
        count(sql, "finance.opening_entry WHERE delta_kobo=10000000", expected);
        count(sql, "finance.opening_entry WHERE delta_kobo=-10000000", expected);
        count(sql, "identity.login_session", 0);
        count(sql, "staff.principal", 0);
        count(sql, """
                registration.audit a JOIN registration.outbox e USING (request_id)
                JOIN finance.wallet_owner o ON o.customer_id=a.customer_id
                JOIN finance.opening_grant g ON (g.ledger_id,g.owner_id)=(o.ledger_id,o.id)
                WHERE g.journal_id=a.journal_id
                """, expected);
    }

    private static void count(Statement sql, String table, int expected) throws SQLException {
        try (var rows = sql.executeQuery("SELECT count(*) FROM " + table)) {
            assertThat(rows.next()).isTrue();
            assertThat(rows.getInt(1)).as(table).isEqualTo(expected);
        }
    }

    private static final class Writer implements AutoCloseable {
        final SingleConnectionDataSource source;
        final Registration service;

        Writer(PostgreSQLContainer db) throws Exception {
            source = new SingleConnectionDataSource(db.createConnection(""), true);
            var jdbc = new JdbcTemplate(source);
            jdbc.execute("SET ROLE zk_registration_writer");
            jdbc.execute("SET lock_timeout='10s'");
            service = new Registration(jdbc, new DataSourceTransactionManager(source));
        }

        public void close() { source.destroy(); }
    }
}
