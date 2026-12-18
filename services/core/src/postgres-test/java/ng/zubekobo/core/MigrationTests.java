package ng.zubekobo.core;

import com.github.dockerjava.api.model.ExposedPort;
import com.github.dockerjava.api.model.PortBinding;
import com.github.dockerjava.api.model.Ports;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

class MigrationTests {
    @Test
    void migratesEmptyDatabaseOnceAndProtectsSessionHashes(@TempDir Path changes) throws Exception {
        var image = DockerImageName.parse("postgres@sha256:b0f9560a2de083e2cc7382e75f808c7381a32852a7ec49117deedb300e552b24");
        try (var db = new PostgreSQLContainer(image)) {
            db.withPassword(UUID.randomUUID().toString());
            db.withCreateContainerCmdModifier(cmd -> cmd.getHostConfig().withPortBindings(
                    new PortBinding(Ports.Binding.bindIp("127.0.0.1"), ExposedPort.tcp(5432))));
            db.start();
            var flyway = Flyway.configure().dataSource(db.getJdbcUrl(), db.getUsername(), db.getPassword())
                    .cleanDisabled(true).load();
            assertThat(flyway.migrate().migrationsExecuted).isEqualTo(1);
            flyway.validate();
            assertThat(flyway.migrate().migrationsExecuted).isZero();
            try (var connection = db.createConnection(""); var sql = connection.createStatement()) {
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
                try (var result = sql.executeQuery("SELECT * FROM demo_session")) {
                    assertThat(result.getMetaData().getColumnCount()).isEqualTo(5);
                    assertThat(result.next()).isTrue();
                    assertThat(result.next()).isFalse();
                }
            }
        }
    }
}
