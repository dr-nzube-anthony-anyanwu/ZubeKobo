package ng.zubekobo.core;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;

@Configuration(proxyBeanMethods = false)
class WebSecurity {
    @Bean
    SecurityFilterChain security(HttpSecurity http) {
        return http
                .logout(logout -> logout.disable())
                .sessionManagement(sessions -> sessions.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .csrf(c -> c.disable()) // read-only: every other method is denied, so no token (or session) is needed
                .authorizeHttpRequests(routes -> routes
                        .requestMatchers(HttpMethod.GET, ReadinessController.PATH).permitAll()
                        .anyRequest().denyAll())
                .build();
    }
}
