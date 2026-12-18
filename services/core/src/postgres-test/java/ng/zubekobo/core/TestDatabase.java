package ng.zubekobo.core;

import com.github.dockerjava.api.model.ExposedPort;
import com.github.dockerjava.api.model.PortBinding;
import com.github.dockerjava.api.model.Ports;
import java.util.UUID;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

final class TestDatabase {
    static PostgreSQLContainer create() {
        var image = DockerImageName.parse("postgres@sha256:b0f9560a2de083e2cc7382e75f808c7381a32852a7ec49117deedb300e552b24");
        var db = new PostgreSQLContainer(image);
        db.withPassword(UUID.randomUUID().toString());
        db.withCreateContainerCmdModifier(cmd -> cmd.getHostConfig().withPortBindings(
                new PortBinding(Ports.Binding.bindIp("127.0.0.1"), ExposedPort.tcp(5432))));
        return db;
    }

    static void provisionRuntime(PostgreSQLContainer db) throws Exception {
        try (var connection = db.createConnection(""); var sql = connection.createStatement()) {
            sql.execute("CREATE ROLE zk_runtime");
            sql.execute("REVOKE ALL ON SCHEMA public FROM PUBLIC");
            sql.execute("GRANT USAGE ON SCHEMA public TO zk_runtime");
        }
    }
}
