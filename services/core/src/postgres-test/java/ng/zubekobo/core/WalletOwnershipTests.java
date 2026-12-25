package ng.zubekobo.core;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class WalletOwnershipTests {
    @Test
    void twoProfilesShareOneLedgerButCannotShareOrDuplicatePrimaryWallets() throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            try (var connection = db.createConnection(""); var sql = connection.createStatement()) {
                for (String schema : new String[]{"identity", "finance"}) {
                    sql.execute(Files.readString(Path.of("../../infra/" + schema + "-roles.sql")));
                    var migrations = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                            .initSql("SET ROLE zk_" + schema + "_owner").defaultSchema(schema)
                            .target(schema.equals("finance") ? "1" : "latest")
                            .createSchemas(false).locations("classpath:db/" + schema).cleanDisabled(true).load();
                    assertThat(migrations.migrate().migrationsExecuted).isEqualTo(schema.equals("finance") ? 1 : 7); // identity V1–V7
                    migrations.validate();
                    assertThat(migrations.migrate().migrationsExecuted).isZero();
                }
                var a = UUID.randomUUID();
                var b = UUID.randomUUID();
                sql.execute("SET ROLE zk_identity_owner");
                sql.execute("SELECT identity.create_profile('" + a + "','kite_01','Blue Kite')");
                sql.execute("SELECT identity.create_profile('" + b + "','kite_02','Red Kite')");
                sql.execute("SET ROLE zk_finance_owner");
                rejected(sql, "SELECT * FROM identity.customer_profile", "42501");
                rejected(sql, """
                        INSERT INTO finance.wallet_owner(ledger_id,customer_id)
                        SELECT id,gen_random_uuid() FROM finance.ledger
                        """, "23503");
                for (var customer : new UUID[]{a,b}) {
                    String owner = "INSERT INTO finance.wallet_owner(ledger_id,customer_id) "
                            + "SELECT id,'" + customer + "' FROM finance.ledger";
                    assertThat(sql.executeUpdate(owner)).isOne();
                    // A second owner for the same customer would bypass the primary wallet limit.
                    rejected(sql, owner, "23505");
                }
                sql.execute("""
                        INSERT INTO finance.account(ledger_id,owner_id)
                        SELECT ledger_id,id FROM finance.wallet_owner
                        """);
                rejected(sql, """
                        INSERT INTO finance.wallet(ledger_id,owner_id,account_id)
                        SELECT a.ledger_id,o.id,a.id FROM finance.account a
                        JOIN finance.wallet_owner o ON o.id<>a.owner_id LIMIT 1
                        """, "23503");
                sql.execute("""
                        INSERT INTO finance.wallet(ledger_id,owner_id,account_id)
                        SELECT ledger_id,owner_id,id FROM finance.account
                        """);
                rejected(sql, """
                        WITH extra AS (
                            INSERT INTO finance.account(ledger_id,owner_id)
                            SELECT ledger_id,id FROM finance.wallet_owner LIMIT 1 RETURNING *
                        )
                        INSERT INTO finance.wallet(ledger_id,owner_id,account_id)
                        SELECT ledger_id,owner_id,id FROM extra
                        """, "23505");
                rejected(sql, "UPDATE finance.wallet SET reference='ZK-00000000000000000000000000000001'", "23505");
                rejected(sql, "UPDATE finance.wallet SET reference='1234567890'", "23514");
                rejected(sql, "UPDATE finance.wallet SET currency='USD'", "23514");
                for (String role : new String[]{"zk_runtime", "zk_login_cleanup", "zk_identity_owner"}) {
                    sql.execute("SET ROLE " + role);
                    rejected(sql, "SELECT * FROM finance.wallet", "42501");
                    rejected(sql, "DELETE FROM finance.account", "42501");
                }
                sql.execute("SET ROLE zk_identity_owner");
                sql.execute("""
                        INSERT INTO identity.login_session(customer_id,token_hash,issued_at,idle_until,absolute_until)
                        SELECT id,sha256(uuid_send(gen_random_uuid())),now()-interval '1 hour',now(),now()
                        FROM identity.customer
                        """);
                sql.execute("SET ROLE zk_login_cleanup");
                try (var rows = sql.executeQuery("SELECT identity.purge_expired_logins()")) {
                    assertThat(rows.next()).isTrue();
                    assertThat(rows.getInt(1)).isEqualTo(2);
                }
                sql.execute("SET ROLE zk_finance_owner");
                try (var rows = sql.executeQuery("""
                        SELECT count(*),count(DISTINCT w.ledger_id),count(DISTINCT o.customer_id),
                               count(DISTINCT w.reference),count(DISTINCT w.account_id)
                        FROM finance.wallet w
                        JOIN finance.wallet_owner o ON (w.ledger_id,w.owner_id)=(o.ledger_id,o.id)
                        JOIN finance.account a ON (a.ledger_id,a.owner_id,a.id)=(w.ledger_id,w.owner_id,w.account_id)
                        WHERE w.currency='NGN' AND w.reference ~ '^ZK-[0-9A-F]{32}$'
                        """)) {
                    assertThat(rows.next()).isTrue();
                    assertThat(rows.getInt(1)).isEqualTo(2);
                    assertThat(rows.getInt(2)).isOne();
                    for (int i=3; i<=5; i++) assertThat(rows.getInt(i)).isEqualTo(2);
                }
                sql.execute("RESET ROLE");
                sql.execute(Files.readString(Path.of("../../infra/opening-role.sql")));
                var upgrade = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                        .initSql("SET ROLE zk_finance_owner").defaultSchema("finance").createSchemas(false)
                        .locations("classpath:db/finance").cleanDisabled(true).load();
                assertThat(upgrade.migrate().migrationsExecuted).isEqualTo(4); // finance V2–V5
                upgrade.validate();
                assertThat(upgrade.migrate().migrationsExecuted).isZero();
                try (var rows = sql.executeQuery("""
                        SELECT (SELECT count(*) FROM finance.wallet),
                               (SELECT count(*) FROM finance.account WHERE kind='OPENING'),
                               (SELECT count(*) FROM finance.opening_grant)
                        """)) {
                    assertThat(rows.next()).isTrue();
                    assertThat(rows.getInt(1)).isEqualTo(2);
                    assertThat(rows.getInt(2)).isOne();
                    assertThat(rows.getInt(3)).isZero();
                }
            }
        }
    }

    private static void rejected(Statement sql, String query, String state) {
        assertThat(assertThrows(SQLException.class, () -> sql.execute(query)).getSQLState()).isEqualTo(state);
    }
}
