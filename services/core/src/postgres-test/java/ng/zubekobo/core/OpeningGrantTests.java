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
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class OpeningGrantTests {
    @Test
    void onlyOneBalancedGrantSurvivesRetriesAndFailures() throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            try (var connection = db.createConnection(""); var sql = connection.createStatement()) {
                sql.execute(Files.readString(Path.of("../../infra/opening-role.sql")));
                for (String schema : new String[]{"identity", "finance"}) {
                    sql.execute(Files.readString(Path.of("../../infra/" + schema + "-roles.sql")));
                    var migrations = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                            .initSql("SET ROLE zk_" + schema + "_owner").defaultSchema(schema)
                            .createSchemas(false).locations("classpath:db/" + schema).cleanDisabled(true).load();
                    assertThat(migrations.migrate().migrationsExecuted).isEqualTo(schema.equals("finance") ? 5 : 7); // finance V1–V5, identity V1–V7
                    migrations.validate();
                }
                UUID a = UUID.randomUUID(), b = UUID.randomUUID();
                sql.execute("SET ROLE zk_identity_owner");
                sql.execute("SELECT identity.create_profile('" + a + "','kite_01','Blue Kite')");
                sql.execute("SELECT identity.create_profile('" + b + "','kite_02','Red Kite')");
                sql.execute("SET ROLE zk_finance_owner");
                for (var customer : new UUID[]{a,b}) {
                    sql.execute("INSERT INTO finance.wallet_owner(ledger_id,customer_id) SELECT id,'"
                            + customer + "' FROM finance.ledger");
                }
                sql.execute("""
                        WITH accounts AS (
                            INSERT INTO finance.account(ledger_id,owner_id)
                            SELECT ledger_id,id FROM finance.wallet_owner RETURNING ledger_id,owner_id,id
                        )
                        INSERT INTO finance.wallet(ledger_id,owner_id,account_id) SELECT * FROM accounts
                        """);
                var start = new CyclicBarrier(2);
                try (var first = new Writer(db); var second = new Writer(db);
                     var pool = Executors.newFixedThreadPool(2)) {
                    var one = pool.submit(() -> first.race(start, a));
                    var two = pool.submit(() -> second.race(start, a));
                    var journal = one.get(25, TimeUnit.SECONDS);
                    assertThat(two.get(25, TimeUnit.SECONDS)).isEqualTo(journal);
                    assertThat(first.grants.post(a)).isEqualTo(journal);
                    verify(sql, 1);

                    // Disposable fault injection after the debit. No production test switch.
                    sql.execute("""
                            CREATE FUNCTION finance.fail_credit() RETURNS trigger LANGUAGE plpgsql AS $$
                            BEGIN
                                IF NEW.delta_kobo > 0 THEN RAISE EXCEPTION 'credit fault' USING ERRCODE='P0099'; END IF;
                                RETURN NEW;
                            END $$;
                            CREATE TRIGGER fail_credit BEFORE INSERT ON finance.opening_entry
                            FOR EACH ROW EXECUTE FUNCTION finance.fail_credit()
                            """);
                    var failure = assertThrows(DataAccessException.class, () -> first.grants.post(b));
                    assertThat(((SQLException) failure.getMostSpecificCause()).getSQLState()).isEqualTo("P0099");
                    verify(sql, 1);
                    sql.execute("DROP TRIGGER fail_credit ON finance.opening_entry");
                    new TransactionTemplate(first.manager).executeWithoutResult(tx -> {
                        first.grants.post(b);
                        tx.setRollbackOnly();
                    });
                    verify(sql, 1);
                    var incomplete = assertThrows(SQLException.class, () -> sql.execute("""
                            INSERT INTO finance.opening_grant(ledger_id,journal_id,owner_id)
                            SELECT ledger_id,gen_random_uuid(),id FROM finance.wallet_owner
                            WHERE id NOT IN (SELECT owner_id FROM finance.opening_grant)
                            """));
                    assertThat(incomplete.getSQLState()).isEqualTo("23514");
                    // Equal amounts still fail if the credit goes to the first customer's wallet.
                    var misdirected = assertThrows(SQLException.class, () -> sql.execute("""
                            WITH pending AS (
                                INSERT INTO finance.opening_grant(ledger_id,journal_id,owner_id)
                                SELECT ledger_id,gen_random_uuid(),id FROM finance.wallet_owner
                                WHERE id NOT IN (SELECT owner_id FROM finance.opening_grant)
                                RETURNING *
                            )
                            INSERT INTO finance.opening_entry(ledger_id,journal_id,account_id,delta_kobo)
                            SELECT p.ledger_id,p.journal_id,a.id,
                                   CASE WHEN a.kind='OPENING' THEN -10000000 ELSE 10000000 END
                            FROM pending p JOIN finance.account a ON a.ledger_id=p.ledger_id
                            WHERE a.kind='OPENING' OR a.owner_id<>p.owner_id
                            """));
                    assertThat(misdirected.getSQLState()).isEqualTo("23514");
                    verify(sql, 1);
                    assertThat(second.grants.post(b)).isNotEqualTo(journal);
                    verify(sql, 2);
                }
                sql.execute("SET ROLE zk_opening_writer");
                for (String table : new String[]{"opening_entry", "opening_grant"}) {
                    for (String action : new String[]{"UPDATE finance." + table + " SET journal_id=gen_random_uuid()",
                            "DELETE FROM finance." + table, "TRUNCATE finance." + table}) {
                        assertThat(assertThrows(SQLException.class, () -> sql.execute(action)).getSQLState())
                                .isEqualTo("42501");
                    }
                }
            }
        }
    }

    private static void verify(Statement sql, int expected) throws SQLException {
        try (var rows = sql.executeQuery("""
                SELECT (SELECT count(*) FROM finance.opening_grant), count(*), sum(e.delta_kobo),
                       count(*) FILTER (WHERE a.kind='OPENING' AND e.delta_kobo=-10000000),
                       count(DISTINCT w.owner_id) FILTER (WHERE w.owner_id=g.owner_id AND e.delta_kobo=10000000)
                FROM finance.opening_entry e
                JOIN finance.opening_grant g USING (ledger_id,journal_id)
                JOIN finance.account a ON (a.ledger_id,a.id)=(e.ledger_id,e.account_id)
                LEFT JOIN finance.wallet w ON (w.ledger_id,w.account_id)=(e.ledger_id,e.account_id)
                """)) {
            assertThat(rows.next()).isTrue();
            assertThat(rows.getInt(1)).isEqualTo(expected);
            assertThat(rows.getInt(2)).isEqualTo(2 * expected);
            assertThat(rows.getLong(3)).isZero();
            assertThat(rows.getInt(4)).isEqualTo(expected);
            assertThat(rows.getInt(5)).isEqualTo(expected);
        }
    }

    private static final class Writer implements AutoCloseable {
        final SingleConnectionDataSource source;
        final DataSourceTransactionManager manager;
        final OpeningGrant grants;

        Writer(PostgreSQLContainer db) throws Exception {
            source = new SingleConnectionDataSource(db.createConnection(""), true);
            var jdbc = new JdbcTemplate(source);
            jdbc.execute("SET ROLE zk_opening_writer");
            jdbc.execute("SET lock_timeout='10s'");
            manager = new DataSourceTransactionManager(source);
            grants = new OpeningGrant(jdbc, manager);
        }

        UUID race(CyclicBarrier start, UUID customer) throws Exception {
            start.await(10, TimeUnit.SECONDS);
            return grants.post(customer);
        }

        public void close() { source.destroy(); }
    }
}
