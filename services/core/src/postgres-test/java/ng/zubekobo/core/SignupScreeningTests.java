package ng.zubekobo.core;

import java.net.InetAddress;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SignupScreeningTests {
    @Test
    void rejectedPasswordLeavesNoCustomerAndTheSameKeyCanRetry() throws Exception {
        try (var db = TestDatabase.create()) {
            db.start();
            TestDatabase.provisionRuntime(db);
            try (var admin = db.createConnection(""); var sql = admin.createStatement();
                 var writer = db.createConnection("")) {
                CustomerLoginTests.provision(db, sql);
                sql.execute(Files.readString(Path.of("../../infra/signup-throttle-grants.sql")));
                var source = new SingleConnectionDataSource(writer, true);
                var jdbc = new JdbcTemplate(source);
                jdbc.execute("SET ROLE zk_registration_writer");
                var screened = new AtomicInteger();
                var screen = new PasswordScreen(List.of("bluekite")) {
                    @Override void check(String username, String display, String password) {
                        screened.incrementAndGet();
                        super.check(username, display, password);
                    }
                };
                var signup = new CustomerSignup(jdbc, new DataSourceTransactionManager(source),
                        new SecureRandom().generateSeed(32), screen);
                var peer = InetAddress.getLoopbackAddress();
                var request = UUID.randomUUID();

                // Hold both password slots: a rejected password must fail before any hashing is attempted.
                var rejected = PasswordWork.run(() -> PasswordWork.run(() -> assertThatThrownBy(() ->
                        signup.register(peer, request, "kite_01", "Blue Kite", "bluekite-bluekite-1", true))
                        .isInstanceOf(PasswordScreen.Rejected.class)));
                assertThat(rejected).isNotNull();
                assertThat(screened.get()).isOne();
                RegistrationTests.verify(sql, 0);
                assertThat(new JdbcTemplate(new SingleConnectionDataSource(admin, true))
                        .queryForObject("SELECT count(*) FROM registration.request", Integer.class)).isZero();
                // The attempt still used one signup slot.
                assertThat(new JdbcTemplate(new SingleConnectionDataSource(admin, true))
                        .queryForObject("SELECT count(*) FROM throttle.signup_slot", Integer.class)).isOne();

                // Same request key with an acceptable password creates exactly one funded customer.
                String good = UUID.randomUUID().toString();
                assertThat(signup.register(peer, request, "kite_01", "Blue Kite", good, true)).isZero();
                RegistrationTests.verify(sql, 1);

                // Login verification is unaffected by the screen.
                jdbc.execute("RESET ROLE");
                jdbc.execute("SET ROLE zk_customer_verifier");
                var login = new CustomerLogin(jdbc, new LoginThrottle(jdbc, new SecureRandom().generateSeed(32)));
                assertThat(login.verify(peer, "KITE_01", good).customerId()).isNotNull();
            }
        }
    }
}
