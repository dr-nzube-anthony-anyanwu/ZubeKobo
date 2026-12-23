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

    // Docker can assign a different ephemeral port on restart. The original JDBC URL is cached.
    static String currentUrl(PostgreSQLContainer db) {
        var info = db.getDockerClient().inspectContainerCmd(db.getContainerId()).exec();
        var binding = info.getNetworkSettings().getPorts().getBindings().get(ExposedPort.tcp(5432))[0];
        if (!"127.0.0.1".equals(binding.getHostIp())) throw new AssertionError("Expected loopback binding");
        return "jdbc:postgresql://127.0.0.1:" + binding.getHostPortSpec() + "/" + db.getDatabaseName();
    }

    static void restart(PostgreSQLContainer db) throws Exception {
        db.getDockerClient().restartContainerCmd(db.getContainerId()).exec();
        for (int i = 0; i < 60; i++) {
            if (db.execInContainer("pg_isready", "-q", "-h", "127.0.0.1").getExitCode() == 0) return;
            Thread.sleep(250);
        }
        throw new AssertionError("Disposable database did not restart");
    }

    static void provisionRuntime(PostgreSQLContainer db) throws Exception {
        try (var connection = db.createConnection(""); var sql = connection.createStatement()) {
            sql.execute("CREATE ROLE zk_runtime");
            sql.execute("REVOKE ALL ON SCHEMA public FROM PUBLIC");
            sql.execute("GRANT USAGE ON SCHEMA public TO zk_runtime");
        }
    }
}
