package ng.zubekobo.core;

import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.Base64;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Bill payments need the Go simulator. Off unless zubekobo.bills.enabled=true. */
@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = "zubekobo.bills.enabled", havingValue = "true")
class PayConfig {
    // Real HTTPS transport only when a simulator address is configured. Tests supply a stub instead.
    @Bean
    @ConditionalOnProperty(name = "zubekobo.pay.url")
    ProviderClient.Transport payTransport(@Value("${zubekobo.pay.url}") String url,
                                          @Value("${zubekobo.pay.cert-file}") String certFile) {
        return new HttpProviderTransport(URI.create(url), Path.of(certFile));
    }

    @Bean
    ProviderClient providerClient(ProviderClient.Transport transport,
                                  @Value("${zubekobo.pay.key-file}") String keyFile) throws Exception {
        byte[] key = Base64.getDecoder().decode(Files.readString(Path.of(keyFile)).strip());
        return new ProviderClient(key, Clock.systemUTC(), transport);
    }
}
