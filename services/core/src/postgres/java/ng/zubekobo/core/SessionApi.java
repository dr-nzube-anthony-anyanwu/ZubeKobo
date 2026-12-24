package ng.zubekobo.core;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.dao.DataAccessException;
import org.springframework.transaction.TransactionException;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.core.annotation.Order;
import org.springframework.http.*;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.HandlerMapping;

@RestController
@ConditionalOnProperty(name = "zubekobo.sessions.enabled", havingValue = "true")
@EnableScheduling
class SessionApi {
    private static final String CREATE = "/api/v1/sessions";
    private static final String CURRENT = CREATE + "/current";
    private static final String RESET = CREATE + "/reset";
    private static final String ACCOUNTS = "/api/v1/accounts";
    private static final String TRANSFERS = "/api/v1/transfers";
    private static final String DETAIL = TRANSFERS + "/{id}";
    private static final String LEDGER = DETAIL + "/ledger";
    private static final String HISTORY = ACCOUNTS + "/{id}/history";
    private static final String COOKIE = "zk_session";
    private final SessionStore sessions;

    private final TransferStore transfers;
    private final TransferReads reads;

    SessionApi(SessionStore sessions, TransferStore transfers, TransferReads reads) {
        this.sessions = sessions;
        this.transfers = transfers;
        this.reads = reads;
    }

    @Bean
    @Order(2)
    static SecurityFilterChain walletAssets(HttpSecurity http) {
        String[] paths = {"/wallet.html", "/wallet.css", "/wallet.js"};
        return http.securityMatcher(paths)
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .logout(l -> l.disable())
                .csrf(c -> c.disable()) // read-only: every other method is denied, so no token (or session) is needed
                .headers(h -> h.contentSecurityPolicy(c -> c.policyDirectives(
                        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; "
                        + "img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"))
                        .addHeaderWriter(new org.springframework.security.web.header.writers.StaticHeadersWriter(
                                "Permissions-Policy", "camera=(), microphone=(), geolocation=()"))
                        .addHeaderWriter(WebPages.ISOLATION))
                .authorizeHttpRequests(r -> r.requestMatchers(HttpMethod.GET, paths).permitAll()
                        .anyRequest().denyAll()).build();
    }

    @Bean
    @Order(1)
    static SecurityFilterChain sessionRoutes(HttpSecurity http) {
        return http.securityMatcher(CREATE, CURRENT, RESET, ACCOUNTS, ACCOUNTS + "/*", TRANSFERS, DETAIL, LEDGER, HISTORY)
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .logout(l -> l.disable())
                // Origin on every write, plus a session-bound proof for reset and transfers.
                .csrf(c -> c.ignoringRequestMatchers(CREATE, RESET, TRANSFERS))
                .authorizeHttpRequests(r -> r
                        .requestMatchers(HttpMethod.POST, CREATE, RESET, TRANSFERS).permitAll()
                        .requestMatchers(HttpMethod.GET, CURRENT, ACCOUNTS, ACCOUNTS + "/*", DETAIL, LEDGER, HISTORY).permitAll()
                        .anyRequest().denyAll())
                .build();
    }

    @ModelAttribute
    void checkRequest(HttpServletRequest request, HttpServletResponse response) {
        response.setHeader("X-Trace-Id", UUID.randomUUID().toString());
        response.setHeader("Cache-Control", "no-store");
        String host = "127.0.0.1:" + request.getLocalPort();
        if (!host.equals(request.getHeader("Host"))) throw new SessionStore.Forbidden();
        if ("POST".equals(request.getMethod())) {
            var origins = Collections.list(request.getHeaders("Origin"));
            if (!origins.equals(List.of("http://" + host))) throw new SessionStore.Forbidden();
        }
        if (request.getQueryString() != null &&
                !HISTORY.equals(request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE))) {
            throw new InvalidInput();
        }
        if (!TRANSFERS.equals(request.getRequestURI()) && (request.getContentLengthLong() > 0
                || request.getHeader("Transfer-Encoding") != null)) throw new InvalidInput();
    }

    private String capability(HttpServletRequest request) {
        String value = null;
        if (request.getCookies() != null) {
            for (var cookie : request.getCookies()) {
                if (!COOKIE.equals(cookie.getName())) continue;
                if (value != null) throw new SessionStore.Expired();
                value = cookie.getValue();
            }
        }
        if (value == null || !value.matches("[A-Za-z0-9_-]{43}")) throw new SessionStore.Expired();
        return value;
    }

    private static String proof(HttpServletRequest request) {
        var proofs = Collections.list(request.getHeaders("X-CSRF-Token"));
        if (proofs.size() != 1) throw new SessionStore.Forbidden();
        return proofs.getFirst();
    }

    @PostMapping(CREATE)
    ResponseEntity<SessionStore.Details> create() {
        return issued(sessions.create());
    }

    @GetMapping(CURRENT)
    SessionStore.Details current(HttpServletRequest request) {
        return sessions.current(capability(request));
    }

    @PostMapping(RESET)
    ResponseEntity<SessionStore.Details> reset(HttpServletRequest request) {
        return issued(sessions.reset(capability(request), proof(request)));
    }

    private ResponseEntity<SessionStore.Details> issued(SessionStore.Issued session) {
        // HTTP on the loopback interface only. A hosted web tier must set Secure.
        var cookie = ResponseCookie.from(COOKIE, session.capability())
                .httpOnly(true).sameSite("Lax").path("/api/v1").maxAge(1800).build();
        return ResponseEntity.status(201).header(HttpHeaders.SET_COOKIE, cookie.toString()).body(session.details());
    }

    @GetMapping(ACCOUNTS)
    List<SessionStore.Account> accounts(HttpServletRequest request) {
        return sessions.accounts(capability(request));
    }

    @GetMapping(ACCOUNTS + "/{id}")
    SessionStore.Account account(@PathVariable String id, HttpServletRequest request) {
        return accounts(request).stream().filter(a -> a.id().toString().equals(id))
                .findFirst().orElseThrow(SessionStore.Missing::new);
    }

    private static class InvalidInput extends RuntimeException {}

    @GetMapping(DETAIL)
    TransferReads.Detail detail(@PathVariable String id, HttpServletRequest request) {
        return reads.detail(capability(request), id);
    }

    @GetMapping(LEDGER)
    TransferReads.Ledger ledger(@PathVariable String id, HttpServletRequest request) {
        return reads.ledger(capability(request), id);
    }

    @GetMapping(HISTORY)
    TransferReads.Page history(@PathVariable String id, HttpServletRequest request) {
        String session = capability(request);
        request.getParameterMap().forEach((name, values) -> {
            if (values.length != 1 || !(name.equals("limit") || name.equals("cursor"))) throw new InvalidInput();
        });
        String limit = request.getParameter("limit");
        if (limit != null && !limit.matches("[1-9]|[1-4][0-9]|50")) throw new InvalidInput();
        return reads.history(session, id, limit == null ? 20 : Integer.parseInt(limit), request.getParameter("cursor"));
    }

    @PostMapping(TRANSFERS)
    ResponseEntity<TransferStore.Receipt> transfer(HttpServletRequest request, HttpServletResponse response)
            throws IOException {
        String session = capability(request);
        var input = TransferInput.read(request);
        var result = transfers.send(session, proof(request), input.key(), input.command(),
                UUID.fromString(response.getHeader("X-Trace-Id")));
        int status = result.replay() ? 200 : result.payment().state().equals("POSTED") ? 201 : 422;
        return ResponseEntity.status(status).body(result.payment());
    }

    @ExceptionHandler({TransferInput.Malformed.class, TransferInput.TooLarge.class, TransferStore.Invalid.class,
            TransferStore.Conflict.class, DataAccessException.class, TransactionException.class})
    ResponseEntity<Map<String, Object>> commandError(RuntimeException e, HttpServletResponse response) {
        HttpStatus status = switch (e) {
            case TransferInput.Malformed x -> HttpStatus.BAD_REQUEST;
            case TransferInput.TooLarge x -> HttpStatus.valueOf(413);
            case TransferStore.Invalid x -> HttpStatus.UNPROCESSABLE_ENTITY;
            case TransferStore.Conflict x -> HttpStatus.CONFLICT;
            default -> HttpStatus.SERVICE_UNAVAILABLE;
        };
        return ResponseEntity.status(status).body(Map.of(
                "code", status == HttpStatus.CONFLICT ? "KEY_CONFLICT" : status.name(),
                "retryable", status == HttpStatus.SERVICE_UNAVAILABLE, "traceId", response.getHeader("X-Trace-Id")));
    }

    @ExceptionHandler({InvalidInput.class, SessionStore.Expired.class, SessionStore.Forbidden.class,
            SessionStore.Missing.class})
    ResponseEntity<Map<String, Object>> error(RuntimeException error, HttpServletResponse response) {
        HttpStatus status = switch (error) {
            case SessionStore.Expired e -> HttpStatus.UNAUTHORIZED;
            case SessionStore.Forbidden e -> HttpStatus.FORBIDDEN;
            case SessionStore.Missing e -> HttpStatus.NOT_FOUND;
            default -> HttpStatus.BAD_REQUEST;
        };
        return ResponseEntity.status(status).body(Map.of("code", status.name(), "retryable", false,
                "traceId", response.getHeader("X-Trace-Id")));
    }
}
