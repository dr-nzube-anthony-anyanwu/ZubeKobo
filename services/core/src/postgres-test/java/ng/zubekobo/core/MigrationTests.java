package ng.zubekobo.core;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class MigrationTests {
    @Test
    void migratesEmptyDatabaseOnceAndProtectsSessionHashes(@TempDir Path changes) throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            var v1 = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                    .target("1").cleanDisabled(true).load();
            assertThat(v1.migrate().migrationsExecuted).isEqualTo(1);
            var v2 = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                    .target("2").cleanDisabled(true).load();
            assertThat(v2.migrate().migrationsExecuted).isEqualTo(1);
            var v3 = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                    .target("3").cleanDisabled(true).load();
            assertThat(v3.migrate().migrationsExecuted).isEqualTo(1);
            try (var connection = db.createConnection(""); var sql = connection.createStatement()) {
                sql.executeUpdate("""
                        INSERT INTO demo_session(id,token_hash,created_at,expires_at)
                        VALUES (gen_random_uuid(),decode(repeat('ef',32),'hex'),now(),now()+interval '30 minutes')
                        """);
            }
            var v4 = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                    .target("4").cleanDisabled(true).load();
            assertThat(v4.migrate().migrationsExecuted).isEqualTo(1);
            var flyway = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                    .cleanDisabled(true).load();
            assertThat(flyway.migrate().migrationsExecuted).isEqualTo(1);
            flyway.validate();
            assertThat(flyway.migrate().migrationsExecuted).isZero();
            try (var connection = db.createConnection(""); var sql = connection.createStatement()) {
                try (var rows = sql.executeQuery("SELECT count(*) FROM account WHERE kind='CLEARING'")) {
                    rows.next();
                    assertThat(rows.getInt(1)).isOne();
                }
                String insert = """
                        INSERT INTO demo_session (id, token_hash, created_at, expires_at)
                        VALUES (gen_random_uuid(), decode(repeat('ab',32),'hex'), now(), now() + interval '30 minutes')
                        """;
                assertThat(sql.executeUpdate(insert)).isOne();
                var duplicate = assertThrows(SQLException.class, () -> sql.executeUpdate(insert));
                assertThat(duplicate.getSQLState()).isEqualTo("23505");
                var truncated = assertThrows(SQLException.class, () -> sql.executeUpdate(insert.replace("32", "31")));
                assertThat(truncated.getSQLState()).isEqualTo("23514");
                var expired = assertThrows(SQLException.class, () ->
                        sql.executeUpdate(insert.replace("30 minutes", "31 minutes").replace("'ab'", "'cd'")));
                assertThat(expired.getSQLState()).isEqualTo("23514");

                // This broken migration exists only in the disposable fixture.
                Files.writeString(changes.resolve("V9999__rollback_probe.sql"), """
                        ALTER TABLE demo_session ADD COLUMN rollback_probe integer;
                        SELECT 1 / 0;
                        """);
                var broken = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                        .locations("classpath:db/migration", "filesystem:" + changes)
                        .cleanDisabled(true).load();
                var failure = assertThrows(FlywayException.class, broken::migrate);
                assertThat(failure).hasStackTraceContaining("division by zero");
                flyway.validate();
                assertThat(flyway.migrate().migrationsExecuted).isZero();
                try (var result = sql.executeQuery("SELECT * FROM demo_session WHERE token_hash=decode(repeat('ab',32),'hex')")) {
                    assertThat(result.getMetaData().getColumnCount()).isEqualTo(5);
                    assertThat(result.next()).isTrue();
                    assertThat(result.next()).isFalse();
                }
            }
        }
    }
}
