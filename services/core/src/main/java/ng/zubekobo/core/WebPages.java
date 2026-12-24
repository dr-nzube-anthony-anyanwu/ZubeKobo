package ng.zubekobo.core;

import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;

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
import org.springframework.security.web.header.HeaderWriter;
import org.springframework.security.web.header.writers.StaticHeadersWriter;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * M5: the customer pages (the static Next.js export in web/out) at the root of this origin, so they use
 * the customer API with its cookies, exact Origin check and CSRF proof unchanged. Off unless
 * zubekobo.web.root names the export folder; then the previous pages move to /classic.
 *
 * Only the export's own pages (its top-level *.html files, read at startup: / for index.html, /login
 * for login.html …) and its /_next and /brand assets are served here, so /api, /health, /wallet.html,
 * /command.html and every other route keep their own handlers and rules. GET and HEAD only, a strict
 * file-name allowlist, nothing outside the folder, and a Content-Security-Policy that also allows the
 * self-hosted fonts. Old /preview addresses redirect permanently to the same page at the root.
 */
@Controller
@ConditionalOnExpression("!'${zubekobo.web.root:}'.isBlank()")
class WebPages {
    static final String LEGACY = "/preview";
    static final String CSP = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; "
            + "connect-src 'self'; img-src 'self' data:; manifest-src 'self'; base-uri 'none'; "
            + "frame-ancestors 'none'; form-action 'none'";
    // M6 (ZAP): every page loads only its own origin, so pages are isolated from other windows and origins.
    static final HeaderWriter ISOLATION = (request, response) -> {
        response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
        response.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
        response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    };
    // Exported names use only these characters. Anything else (%, \, :, spaces) is simply not found.
    private static final Pattern SAFE = Pattern.compile("(/[A-Za-z0-9_~-][A-Za-z0-9._~-]*)*/?");
    private static final Pattern PAGE = Pattern.compile("[a-z0-9-]{1,40}");
    private static final Logger LOG = LoggerFactory.getLogger(WebPages.class);

    private final Path root;

    WebPages(@Value("${zubekobo.web.root}") String root) throws IOException {
        this.root = folder(root);
        if (Files.isRegularFile(this.root.resolve("index.html"))) {
            LOG.info("Customer pages are served at / from {} ({} pages). The previous pages are at /classic.",
                    this.root, pages(this.root).size());
        } else {
            LOG.warn("Customer pages are enabled but {} has no index.html. Run `npm run build` in web/.", this.root);
        }
    }

    static Path folder(String root) throws IOException {
        Path folder = Path.of(root.strip()).toAbsolutePath().normalize();
        return Files.isDirectory(folder) ? folder.toRealPath() : folder;
    }

    /** "/" for index.html and "/name" for every other top-level name.html (404.html excluded). */
    static List<String> pages(Path root) throws IOException {
        var pages = new ArrayList<String>();
        if (!Files.isDirectory(root)) return pages;
        try (Stream<Path> files = Files.list(root)) {
            files.filter(Files::isRegularFile).map(f -> f.getFileName().toString())
                    .filter(n -> n.endsWith(".html")).map(n -> n.substring(0, n.length() - 5))
                    .filter(n -> n.equals("index") || (PAGE.matcher(n).matches() && !n.equals("404")))
                    .sorted().forEach(n -> pages.add(n.equals("index") ? "/" : "/" + n));
        }
        return pages;
    }

    // Before the current pages' chain, which also matches "/" but does not allow fonts.
    @Bean
    @Order(0)
    static SecurityFilterChain webPagesChain(HttpSecurity http, @Value("${zubekobo.web.root}") String root) throws Exception {
        var paths = new ArrayList<>(pages(folder(root)));
        paths.addAll(List.of("/_next/**", "/brand/**", LEGACY, LEGACY + "/**"));
        String[] matched = paths.toArray(String[]::new);
        return http.securityMatcher(matched)
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .logout(l -> l.disable())
                .csrf(c -> c.disable()) // read-only: every other method is denied below
                .headers(h -> h.contentSecurityPolicy(c -> c.policyDirectives(CSP))
                        // Only this origin may ask for the camera (Verify selfie step, QR scanning).
                        .addHeaderWriter(new StaticHeadersWriter("Permissions-Policy",
                                "camera=(self), microphone=(), geolocation=()"))
                        .addHeaderWriter(new StaticHeadersWriter("Referrer-Policy", "no-referrer"))
                        .addHeaderWriter(ISOLATION))
                .authorizeHttpRequests(r -> r
                        .requestMatchers(HttpMethod.GET, matched).permitAll()
                        .requestMatchers(HttpMethod.HEAD, matched).permitAll()
                        .anyRequest().denyAll())
                .build();
    }

    @GetMapping({"/", "/{page:[a-z0-9-]{1,40}}", "/_next/**", "/brand/**"})
    ResponseEntity<Resource> file(HttpServletRequest request) throws IOException {
        Path file = locate(request.getRequestURI().substring(request.getContextPath().length()));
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

    /** /preview/send?x → /send?x. Same origin and a validated path only, so it cannot redirect elsewhere. */
    @GetMapping({LEGACY, LEGACY + "/**"})
    ResponseEntity<Void> legacy(HttpServletRequest request) {
        String rest = request.getRequestURI().substring(request.getContextPath().length() + LEGACY.length());
        if (!SAFE.matcher(rest).matches()) return ResponseEntity.notFound().build();
        String target = rest.isEmpty() || rest.equals("/") ? "/" : rest;
        String query = request.getQueryString();
        if (query != null && query.length() <= 512 && query.chars().allMatch(c -> c > 32 && c < 127 && c != '\\')) {
            target += "?" + query;
        }
        return ResponseEntity.status(HttpStatus.MOVED_PERMANENTLY).location(URI.create(target)).build();
    }

    /** / → index.html, /login → login.html, /_next/x.js → _next/x.js. Null when absent. */
    Path locate(String path) throws IOException {
        if (!SAFE.matcher(path).matches()) return null;
        String name = path.isEmpty() || path.equals("/") ? "/index.html" : path.endsWith("/") ? path + "index.html" : path;
        String last = name.substring(name.lastIndexOf('/') + 1);
        if (!last.contains(".")) name += ".html";
        Path file = root.resolve(name.substring(1)).normalize();
        if (!file.startsWith(root) || !Files.isRegularFile(file)) return null;
        return file.toRealPath().startsWith(root) ? file : null;
    }
}
