package ng.zubekobo.core;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.transaction.support.TransactionTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class CustomerCredentialTests {
    @Test
    void upgradeKeepsProfilesAndSeparatesRegistrationFromVerification() throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            try (var connection = db.createConnection(""); var sql = connection.createStatement()) {
                sql.execute(Files.readString(Path.of("../../infra/identity-roles.sql")));
                var config = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                        .initSql("SET ROLE zk_identity_owner").defaultSchema("identity").createSchemas(false)
                        .locations("classpath:db/identity").cleanDisabled(true);
                assertThat(config.target("2").load().migrate().migrationsExecuted).isEqualTo(2);
                UUID a = UUID.randomUUID(), b = UUID.randomUUID();
                sql.execute("SET ROLE zk_identity_owner");
                sql.execute("SELECT identity.create_profile('" + a + "','kite_01','Blue Kite')");
                sql.execute("SELECT identity.create_profile('" + b + "','kite_02','Red Kite')");
                sql.execute("RESET ROLE");
                var latest = config.target("latest").load();
                assertThat(latest.migrate().migrationsExecuted).isEqualTo(5); // V3–V7
                latest.validate();
                assertThat(latest.migrate().migrationsExecuted).isZero();
                sql.execute(Files.readString(Path.of("../../infra/credential-roles.sql")));
                var source = new SingleConnectionDataSource(connection, true);
                var jdbc = new JdbcTemplate(source);
                var store = new CustomerCredentials(jdbc);
                var tx = new TransactionTemplate(new DataSourceTransactionManager(source));
                String raw = UUID.randomUUID().toString();
                var first = CustomerPassword.hash(raw);
                var second = CustomerPassword.hash(raw);
                sql.execute("SET ROLE zk_credential_reader");
                assertThat(store.matches(a, raw)).isFalse();
                sql.execute("SET ROLE zk_credential_writer");
                assertThrows(IllegalStateException.class, () -> store.insert(a, first));
                tx.executeWithoutResult(status -> {
                    assertThrows(IllegalStateException.class, () -> CustomerPassword.hash(raw));
                    store.insert(a, first);
                    status.setRollbackOnly();
                });
                tx.executeWithoutResult(status -> {
                    store.insert(a, first);
                    store.insert(b, second);
                });
                for (String role : new String[]{"zk_runtime","zk_login_cleanup","zk_credential_writer","zk_credential_reader"}) {
                    sql.execute("SET ROLE " + role);
                    denied(sql, "SELECT * FROM identity.customer_credential");
                    denied(sql, "DELETE FROM identity.customer_credential");
                    denied(sql, "UPDATE identity.customer_credential SET password_hash=NULL");
                    if (!role.equals("zk_credential_reader")) denied(sql, "SELECT identity.credential_for(gen_random_uuid())");
                    if (!role.equals("zk_credential_writer")) denied(sql, "INSERT INTO identity.customer_credential DEFAULT VALUES");
                }
                assertThat(store.matches(a, raw)).isTrue();
                assertThat(store.matches(b, raw)).isTrue();
                assertThat(store.matches(a, raw + "x")).isFalse();
                sql.execute("SET ROLE zk_identity_owner");
                assertThat(jdbc.queryForObject("""
                        SELECT count(DISTINCT password_hash)=2 AND bool_and(password_hash LIKE '$argon2id$%')
                        FROM identity.customer_credential
                        """, Boolean.class)).isTrue();
                var malformed = assertThrows(SQLException.class, () ->
                        sql.execute("UPDATE identity.customer_credential SET password_hash='invalid'"));
                assertThat(malformed.getSQLState()).isEqualTo("23514");
            }
        }
    }

    private static void denied(java.sql.Statement sql, String query) {
        assertThat(assertThrows(SQLException.class, () -> sql.execute(query)).getSQLState()).isEqualTo("42501");
    }
}
