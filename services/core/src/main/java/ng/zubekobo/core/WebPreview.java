package ng.zubekobo.core;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Pattern;

import jakarta.servlet.http.HttpServletRequest;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Bean;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.header.writers.StaticHeadersWriter;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * M5: serves the static Next.js export (web/out) at /preview from this same origin, so the new
 * pages use the existing customer API with its cookies, exact Origin check and CSRF proof unchanged.
 * Off unless zubekobo.web.root names the export folder. Read-only files: GET and HEAD only, a strict
 * file-name allowlist, nothing outside the folder (symbolic links included), and the same
 * Content-Security-Policy as the current customer pages. No server-side code runs for these pages.
 */
@Controller
@ConditionalOnExpression("!'${zubekobo.web.root:}'.isBlank()")
class WebPreview {
    static final String BASE = "/preview";
    static final String CSP = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; "
            + "connect-src 'self'; img-src 'self' data:; manifest-src 'self'; base-uri 'none'; "
            + "frame-ancestors 'none'; form-action 'none'";
    // Exported names use only these characters. Anything else (%, \, :, spaces) is simply not found.
    private static final Pattern SAFE = Pattern.compile("(/[A-Za-z0-9_~-][A-Za-z0-9._~-]*)*/?");
    private static final Logger LOG = LoggerFactory.getLogger(WebPreview.class);

    private final Path root;

    WebPreview(@Value("${zubekobo.web.root}") String root) throws IOException {
        Path folder = Path.of(root.strip()).toAbsolutePath().normalize();
        this.root = Files.isDirectory(folder) ? folder.toRealPath() : folder;
        if (Files.isRegularFile(this.root.resolve("index.html"))) {
            LOG.info("New customer pages (preview) are served at {} from {}", BASE, this.root);
        } else {
            LOG.warn("New customer pages are enabled but {} has no index.html. Run `npm run build` in web/.", this.root);
        }
    }

    @Bean
    @Order(7)
    static SecurityFilterChain previewPages(HttpSecurity http) {
        return http.securityMatcher(BASE, BASE + "/**")
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .logout(l -> l.disable())
                .csrf(c -> c.disable()) // read-only: every other method is denied below
                .headers(h -> h.contentSecurityPolicy(c -> c.policyDirectives(CSP))
                        // Same as the current customer pages: only this origin may ask for the camera,
                        // for the optional on-device selfie step. The picture never leaves the page.
                        .addHeaderWriter(new StaticHeadersWriter("Permissions-Policy",
                                "camera=(self), microphone=(), geolocation=()"))
                        .addHeaderWriter(new StaticHeadersWriter("Referrer-Policy", "no-referrer")))
                .authorizeHttpRequests(r -> r
                        .requestMatchers(HttpMethod.GET, BASE, BASE + "/**").permitAll()
                        .requestMatchers(HttpMethod.HEAD, BASE, BASE + "/**").permitAll()
                        .anyRequest().denyAll())
                .build();
    }

    @GetMapping({BASE, BASE + "/**"})
    ResponseEntity<Resource> file(HttpServletRequest request) throws IOException {
        String rest = request.getRequestURI().substring(request.getContextPath().length() + BASE.length());
        Path file = locate(rest);
        if (file != null) {
            MediaType type = MediaTypeFactory.getMediaType(file.getFileName().toString())
                    .orElse(MediaType.APPLICATION_OCTET_STREAM);
            return ResponseEntity.ok().contentType(type).body(new FileSystemResource(file));
        }
        // A real 404 with the export's own page, without forwarding to /error.
        Path missing = locate("/404.html");
        var response = ResponseEntity.status(HttpStatus.NOT_FOUND);
        return missing == null ? response.build()
                : response.contentType(MediaType.TEXT_HTML).body(new FileSystemResource(missing));
    }

    /** /preview → index.html, /preview/login → login.html, /preview/x.js → x.js. Null when absent. */
    Path locate(String rest) throws IOException {
        if (!SAFE.matcher(rest).matches()) return null;
        String name = rest.isEmpty() ? "/index.html" : rest.endsWith("/") ? rest + "index.html" : rest;
        String last = name.substring(name.lastIndexOf('/') + 1);
        if (!last.contains(".")) name += ".html";
        Path file = root.resolve(name.substring(1)).normalize();
        if (!file.startsWith(root) || !Files.isRegularFile(file)) return null;
        return file.toRealPath().startsWith(root) ? file : null;
    }
}
