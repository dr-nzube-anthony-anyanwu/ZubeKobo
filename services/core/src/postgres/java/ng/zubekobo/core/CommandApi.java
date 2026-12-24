package ng.zubekobo.core;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.header.writers.StaticHeadersWriter;
import org.springframework.transaction.TransactionException;
import org.springframework.web.bind.annotation.*;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Private Command API for staff. Separate cookies, separate CSRF derivation and separate database roles
 * from customer access. Anonymous requests get 401 and customer or demo sessions get 403. Every request
 * is authorized in PostgreSQL against the current session, grant version and permission.
 */
@RestController
@ConditionalOnProperty(name = "zubekobo.command.enabled", havingValue = "true")
class CommandApi {
    private static final Logger LOG = LoggerFactory.getLogger(CommandApi.class);
    static final String BASE = "/api/v1/command";
    private static final String ENROLL_START = BASE + "/enrollment/start";
    private static final String ENROLL = BASE + "/enrollment";
    private static final String LOGIN = BASE + "/login";
    private static final String MFA = BASE + "/mfa/verify";
    private static final String STEP_UP = BASE + "/step-up";
    private static final String LOGOUT = BASE + "/logout";
    private static final String FACTOR_START = BASE + "/factor/start";
    private static final String FACTOR_RESET = BASE + "/factor/reset";
    private static final String ME = BASE + "/me";
    private static final String OVERVIEW = BASE + "/overview";
    private static final String ACTIVITY = BASE + "/activity";
    private static final String REVIEWS = BASE + "/reviews";
    private static final String DECISION = REVIEWS + "/{key}/decision";
    private static final String AUDIT = BASE + "/audit";
    // Phase I: PIN recovery reviews and the masked security activity, behind SECURITY_REVIEW.
    private static final String SECURITY = BASE + "/security";
    // M4: transfers held by Shield, released or rejected by a reviewer with SECURITY_REVIEW and a fresh code.
    private static final String RISK = BASE + "/risk";
    // account.css is shared. When customer pages are on, their chain (lower order) serves it first.
    private static final String[] PAGES = {"/command.html", "/command.css", "/command.js", "/account.css"};
    private static final Set<String> FOREIGN_SESSIONS = Set.of("zk_customer", "__Host-zk-customer", "zk_session");
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9_-]{43}");
    private static final ZoneId LAGOS = ZoneId.of("Africa/Lagos");
    private static final JsonMapper JSON = JsonMapper.builder().build();

    record Stage(String stage, int expiresInSeconds) {}
    record SignedIn(String csrfToken, Instant absoluteUntil) {
        @Override public String toString() { return "SignedIn[redacted]"; }
    }
    record Me(String username, List<String> permissions, Instant idleUntil, Instant absoluteUntil, Instant freshUntil,
              boolean factorResetRequired, String csrfToken) {
        @Override public String toString() { return "StaffMe[redacted]"; }
    }

    static final class StepUpRequired extends RuntimeException {}
    static final class FactorResetRequired extends RuntimeException {}
    static final class Denied extends RuntimeException {}

    private final StaffDatabase db;
    private final StaffAuth auth;
    private final ObjectProvider<BillService> bills;
    private final SecretKeySpec csrfKey;
    private final String origin;  // null on loopback: http://127.0.0.1 on the receiving port
    private final String sessionCookie;
    private final String challengeCookie;
    private final RiskReviews riskReviews;

    CommandApi(StaffDatabase db, ObjectProvider<BillService> bills,
               @Value("${zubekobo.command.origin:loopback}") String origin,
               @Value("${zubekobo.command.key:}") String configuredKey,
               @Value("${zubekobo.intelligence.enabled:false}") boolean intelligenceEnabled,
               @Value("${zubekobo.intelligence.url:http://127.0.0.1:8095}") String intelligenceUrl,
               @Value("${zubekobo.intelligence.key:}") String intelligenceKey) {
        this.db = db;
        riskReviews = new RiskReviews(IntelligenceClient.create(intelligenceEnabled, intelligenceUrl, intelligenceKey));
        this.bills = bills;
        auth = new StaffAuth(db.auth);
        if ("loopback".equals(origin)) {
            this.origin = null;
        } else {
            var uri = URI.create(origin);
            if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null
                    || !origin.equals("https://" + uri.getHost() + (uri.getPort() < 0 ? "" : ":" + uri.getPort()))) {
                throw new IllegalArgumentException("Expected a Command HTTPS origin");
            }
            this.origin = origin;
        }
        sessionCookie = this.origin == null ? "zk_staff" : "__Host-zk-staff";
        challengeCookie = this.origin == null ? "zk_staff_mfa" : "__Host-zk-staff-mfa";
        byte[] key;
        if (configuredKey.isBlank()) {
            key = new byte[32];
            new SecureRandom().nextBytes(key);
        } else {
            key = Base64.getDecoder().decode(configuredKey.strip());
        }
        csrfKey = new SecretKeySpec(key, "HmacSHA256");
    }

    // ---- security chains -------------------------------------------------------------------------

    @Bean
    @Order(5)
    static SecurityFilterChain commandRoutes(HttpSecurity http) {
        return http.securityMatcher(BASE + "/**")
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .logout(l -> l.disable())
                // Exact Origin on every POST plus a session-bound proof on authenticated writes.
                .csrf(c -> c.ignoringRequestMatchers(BASE + "/**"))
                .authorizeHttpRequests(r -> r
                        .requestMatchers(HttpMethod.POST, ENROLL_START, ENROLL, LOGIN, MFA, STEP_UP, LOGOUT,
                                FACTOR_START, FACTOR_RESET, REVIEWS + "/*/decision", SECURITY + "/recoveries/*/decision", RISK + "/*/decision").permitAll()
                        .requestMatchers(HttpMethod.GET, ME, OVERVIEW, ACTIVITY, REVIEWS, AUDIT, SECURITY, RISK).permitAll()
                        .anyRequest().denyAll())
                .build();
    }

    @Bean
    @Order(6)
    static SecurityFilterChain commandPages(HttpSecurity http) {
        return http.securityMatcher(PAGES)
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .logout(l -> l.disable())
                .csrf(c -> c.disable()) // read-only: every other method is denied, so no token (or session) is needed
                .headers(h -> h.contentSecurityPolicy(c -> c.policyDirectives(
                        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; "
                        + "img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"))
                        .referrerPolicy(r -> r.policy(
                                org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER))
                        .addHeaderWriter(new StaticHeadersWriter("Permissions-Policy",
                                "camera=(), microphone=(), geolocation=()"))
                        .addHeaderWriter(WebPages.ISOLATION))
                .authorizeHttpRequests(r -> r.requestMatchers(HttpMethod.GET, PAGES).permitAll()
                        .anyRequest().denyAll())
                .build();
    }

    // ---- request checks --------------------------------------------------------------------------

    private String expectedOrigin(HttpServletRequest request) {
        return origin == null ? "http://127.0.0.1:" + request.getLocalPort() : origin;
    }

    @ModelAttribute
    void checkRequest(HttpServletRequest request, HttpServletResponse response) {
        UUID trace = UUID.randomUUID();
        request.setAttribute("zk.trace", trace);
        response.setHeader("X-Trace-Id", trace.toString());
        response.setHeader("Cache-Control", "no-store");
        String expected = expectedOrigin(request);
        if (origin == null && !("127.0.0.1".equals(request.getLocalAddr())
                && "127.0.0.1".equals(request.getRemoteAddr()))) throw new CustomerApi.Forbidden();
        if (origin != null && !request.isSecure()) throw new CustomerApi.Forbidden();
        if (!expected.substring(expected.indexOf("://") + 3).equals(request.getHeader("Host"))) {
            throw new CustomerApi.Forbidden();
        }
        if ("POST".equals(request.getMethod())) {
            var origins = Collections.list(request.getHeaders("Origin"));
            if (origins.size() != 1 || !expected.equals(origins.getFirst())) throw new CustomerApi.Forbidden();
        }
        String path = request.getRequestURI();
        if (request.getQueryString() != null && !("GET".equals(request.getMethod())
                && (OVERVIEW.equals(path) || ACTIVITY.equals(path) || AUDIT.equals(path)))) {
            throw new CustomerApi.Malformed();
        }
    }

    private static UUID trace(HttpServletRequest request) {
        return (UUID) request.getAttribute("zk.trace");
    }

    private String cookie(HttpServletRequest request, String name) {
        String value = null;
        if (request.getCookies() != null) {
            for (var cookie : request.getCookies()) {
                if (!name.equals(cookie.getName())) continue;
                if (value != null) return null;
                value = cookie.getValue();
            }
        }
        return value != null && TOKEN.matcher(value).matches() ? value : null;
    }

    /** No staff session: a customer or demo session is refused with 403, anything else with 401. */
    private RuntimeException notStaff(HttpServletRequest request) {
        if (request.getCookies() != null) {
            for (var cookie : request.getCookies()) {
                if (FOREIGN_SESSIONS.contains(cookie.getName())) return new CustomerApi.Forbidden();
            }
        }
        return new CustomerApi.Unauthenticated();
    }

    private String csrf(String token) {
        try {
            var mac = Mac.getInstance("HmacSHA256");
            mac.init(csrfKey);
            mac.update("staff-csrf/v1/".getBytes(StandardCharsets.US_ASCII));
            return Base64.getUrlEncoder().withoutPadding()
                    .encodeToString(mac.doFinal(token.getBytes(StandardCharsets.US_ASCII)));
        } catch (GeneralSecurityException failure) {
            throw new IllegalStateException("Cannot derive CSRF proof", failure);
        }
    }

    private String authorizedWrite(HttpServletRequest request) {
        String token = cookie(request, sessionCookie);
        if (token == null) throw notStaff(request);
        var proofs = Collections.list(request.getHeaders("X-CSRF-Token"));
        if (proofs.size() != 1 || !MessageDigest.isEqual(csrf(token).getBytes(StandardCharsets.US_ASCII),
                proofs.getFirst().getBytes(StandardCharsets.US_ASCII))) throw new CustomerApi.Forbidden();
        return token;
    }

    /** Authorizes one read in its own committed transaction, then returns the session token. */
    private String gate(HttpServletRequest request, String permission, String target) {
        String token = cookie(request, sessionCookie);
        switch (auth.authorize(token, permission, false, trace(request), target)) {
            case "ALLOWED" -> { return token; }
            case "DENIED" -> throw new Denied();
            case "FACTOR_RESET_REQUIRED" -> throw new FactorResetRequired();
            default -> throw notStaff(request);
        }
    }

    private ResponseCookie responseCookie(String name, String value, long seconds) {
        return ResponseCookie.from(name, value).httpOnly(true).secure(origin != null).sameSite("Strict")
                .path(origin == null ? BASE : "/").maxAge(seconds).build();
    }

    // ---- enrollment ------------------------------------------------------------------------------

    @PostMapping(ENROLL_START)
    StaffAuth.Enrollment startEnrollment(HttpServletRequest request) {
        var data = CustomerApi.body(request, Set.of("invitation"));
        return auth.startEnrollment(invitation(data));
    }

    @PostMapping(ENROLL)
    ResponseEntity<Map<String, Object>> enroll(HttpServletRequest request) {
        var data = CustomerApi.body(request, Set.of("invitation", "username", "password", "secret", "code"));
        var codes = auth.enroll(invitation(data), CustomerApi.text(data, "username"), CustomerApi.text(data, "password"),
                CustomerApi.text(data, "secret"), CustomerApi.text(data, "code"), trace(request));
        return ResponseEntity.status(201).body(Map.of("recoveryCodes", codes));
    }

    private static String invitation(JsonNode data) {
        String value = CustomerApi.text(data, "invitation");
        if (!TOKEN.matcher(value).matches()) throw new CustomerApi.NotFound();
        return value;
    }

    // ---- sign-in ---------------------------------------------------------------------------------

    @PostMapping(LOGIN)
    ResponseEntity<Stage> login(HttpServletRequest request) {
        var data = CustomerApi.body(request, Set.of("username", "password"));
        String challenge = auth.password(CustomerApi.text(data, "username"), CustomerApi.text(data, "password"),
                trace(request));
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, responseCookie(challengeCookie, challenge, 300).toString())
                .body(new Stage("MFA_REQUIRED", 300));
    }

    @PostMapping(MFA)
    ResponseEntity<SignedIn> verify(HttpServletRequest request) {
        var data = CustomerApi.bodyOf(request);
        boolean byCode = data.size() == 1 && data.has("code");
        boolean byRecovery = data.size() == 1 && data.has("recoveryCode");
        if (!byCode && !byRecovery) throw new CustomerApi.Malformed();
        String challenge = cookie(request, challengeCookie);
        if (challenge == null) throw new CustomerApi.Unauthenticated();
        String previous = cookie(request, sessionCookie);
        var session = auth.verify(challenge, byCode ? CustomerApi.text(data, "code") : null,
                byRecovery ? CustomerApi.text(data, "recoveryCode") : null, trace(request));
        if (previous != null) auth.logout(previous, trace(request));
        long seconds = Math.max(1, session.absoluteUntil().getEpochSecond() - Instant.now().getEpochSecond());
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, responseCookie(sessionCookie, session.token(), seconds).toString())
                .header(HttpHeaders.SET_COOKIE, responseCookie(challengeCookie, "", 0).toString())
                .body(new SignedIn(csrf(session.token()), session.absoluteUntil()));
    }

    @PostMapping(STEP_UP)
    Map<String, Object> stepUp(HttpServletRequest request) {
        var data = CustomerApi.body(request, Set.of("code"));
        String token = authorizedWrite(request);
        return Map.of("freshUntil", auth.stepUp(token, CustomerApi.text(data, "code"), trace(request)));
    }

    @PostMapping(LOGOUT)
    ResponseEntity<Void> logout(HttpServletRequest request) {
        CustomerApi.noBody(request);
        auth.logout(authorizedWrite(request), trace(request));
        return ResponseEntity.noContent()
                .header(HttpHeaders.SET_COOKIE, responseCookie(sessionCookie, "", 0).toString()).build();
    }

    // A recovery code opens a restricted session that can only replace the authenticator.
    @PostMapping(FACTOR_START)
    StaffAuth.Enrollment startFactorReset(HttpServletRequest request) {
        CustomerApi.noBody(request);
        return auth.startFactorReset(authorizedWrite(request));
    }

    @PostMapping(FACTOR_RESET)
    ResponseEntity<Map<String, Object>> resetFactor(HttpServletRequest request) {
        var data = CustomerApi.body(request, Set.of("secret", "code"));
        var codes = auth.resetFactor(authorizedWrite(request), CustomerApi.text(data, "secret"),
                CustomerApi.text(data, "code"), trace(request));
        return ResponseEntity.status(201)
                .header(HttpHeaders.SET_COOKIE, responseCookie(sessionCookie, "", 0).toString())
                .body(Map.of("recoveryCodes", codes));
    }

    @GetMapping(ME)
    Me me(HttpServletRequest request) {
        CustomerApi.noBody(request);
        String token = cookie(request, sessionCookie);
        var me = token == null ? null : auth.me(token);
        if (me == null) throw notStaff(request);
        return new Me(me.username(), me.permissions(), me.idleUntil(), me.absoluteUntil(), me.freshUntil(),
                me.restricted(), csrf(token));
    }

    // ---- reads -----------------------------------------------------------------------------------

    @GetMapping(OVERVIEW)
    Map<String, Object> overview(HttpServletRequest request, @RequestParam(defaultValue = "7d") String range) {
        CustomerApi.noBody(request);
        int days = switch (range) {
            case "today" -> 1;
            case "7d" -> 7;
            case "30d" -> 30;
            default -> throw new CustomerApi.Malformed();
        };
        String token = gate(request, "OVERVIEW_READ", "COMMAND_OVERVIEW");
        Instant now = Instant.now();
        LocalDate today = LocalDate.ofInstant(now, LAGOS);
        Instant from = today.minusDays(days - 1L).atStartOfDay(LAGOS).toInstant();
        Instant to = today.plusDays(1).atStartOfDay(LAGOS).toInstant();
        var body = new LinkedHashMap<String, Object>();
        body.put("range", range);
        body.put("timeZone", "Africa/Lagos");
        body.put("from", from);
        body.put("to", to);
        body.put("asOf", now);
        var sources = new LinkedHashMap<String, String>();
        try {
            String figures = db.command.queryForObject("SELECT command.overview(?,?,?)", String.class,
                    SessionStore.digest(token), java.sql.Timestamp.from(from), java.sql.Timestamp.from(to));
            body.put("figures", JSON.readTree(figures));
            sources.put("ledger", "CONNECTED");
            sources.put("verification", "CONNECTED");
        } catch (DataAccessException failure) {
            if (zkState(failure) != null) throw failure;
            // Unavailable is never shown as zero.
            body.put("figures", null);
            sources.put("ledger", "NOT_CONNECTED");
            sources.put("verification", "NOT_CONNECTED");
            LOG.warn("Command overview unavailable: {}", failure.getClass().getSimpleName());
        }
        sources.put("billProvider", bills.getIfAvailable() == null ? "NOT_CONNECTED" : "CONFIGURED");
        body.put("sources", sources);
        return body;
    }

    private static java.sql.Timestamp before(String value) {
        if (value == null) return null;
        try {
            return java.sql.Timestamp.from(Instant.parse(value));
        } catch (DateTimeParseException e) {
            throw new CustomerApi.Malformed();
        }
    }

    @GetMapping(ACTIVITY)
    Map<String, Object> activity(HttpServletRequest request, @RequestParam(required = false) String before,
                                 @RequestParam(required = false) String group) {
        CustomerApi.noBody(request);
        var cursor = before(before);
        if (group != null && !Set.of("CUSTOMERS", "TRANSFERS", "BILLS", "SAVINGS", "LOANS", "VERIFICATION").contains(group)) {
            throw new CustomerApi.Malformed();
        }
        String token = gate(request, "OVERVIEW_READ", "COMMAND_ACTIVITY");
        var items = db.command.query("SELECT * FROM command.activity(?,?,?,20)", (row, n) -> {
            var item = new LinkedHashMap<String, Object>();
            item.put("at", row.getTimestamp("r_at").toInstant());
            item.put("kind", row.getString("r_kind"));
            item.put("customer", row.getString("r_customer"));
            long amount = row.getLong("r_amount_kobo");
            item.put("amountKobo", row.wasNull() ? null : amount);
            item.put("detail", row.getString("r_detail"));
            return item;
        }, SessionStore.digest(token), cursor, group);
        var body = new LinkedHashMap<String, Object>();
        body.put("items", items);
        body.put("nextBefore", items.size() == 20 ? items.getLast().get("at") : null);
        return body;
    }

    @GetMapping(REVIEWS)
    Map<String, Object> reviews(HttpServletRequest request) {
        CustomerApi.noBody(request);
        String token = gate(request, "VERIFY_REVIEW", "TIER3_REVIEW_QUEUE");
        var items = db.command.query("SELECT * FROM command.review_queue(?)", (row, n) -> {
            var item = new LinkedHashMap<String, Object>();
            item.put("requestKey", row.getObject("r_key", UUID.class));
            item.put("customer", row.getString("r_customer"));
            item.put("fromTier", row.getString("r_from"));
            item.put("toTier", row.getString("r_to"));
            item.put("address", row.getString("r_fixture_label"));
            item.put("bill", row.getString("r_extra_label"));
            item.put("waitingSince", row.getTimestamp("r_waiting_since").toInstant());
            // The deterministic fixture check, shown as a hint. The reviewer decides.
            var hint = VerifyService.decide("TIER_3", row.getString("r_fixture"), row.getString("r_extra"));
            var suggestion = new LinkedHashMap<String, Object>();
            suggestion.put("outcome", hint.outcome());
            suggestion.put("reason", hint.reason());
            item.put("simulatedCheck", suggestion);
            return item;
        }, SessionStore.digest(token));
        return Map.of("items", items);
    }

    @GetMapping(SECURITY)
    Map<String, Object> security(HttpServletRequest request) {
        CustomerApi.noBody(request);
        String token = gate(request, "SECURITY_REVIEW", "SECURITY_QUEUE");
        byte[] digest = SessionStore.digest(token);
        var body = new LinkedHashMap<String, Object>();
        body.put("recoveries", db.command.query("SELECT * FROM security.recovery_queue(?)", (r, n) -> {
            var item = new LinkedHashMap<String, Object>();
            item.put("id", r.getObject("r_id", UUID.class));
            item.put("customer", r.getString("r_customer"));
            item.put("requestedAt", r.getTimestamp("r_requested").toInstant());
            item.put("failuresToday", r.getInt("r_failures_today"));
            item.put("lockoutsToday", r.getInt("r_lockouts_today"));
            return item;
        }, digest));
        body.put("activity", db.command.query("SELECT * FROM security.activity_feed(?)", (r, n) -> Map.of(
                "at", r.getTimestamp("r_at").toInstant(), "kind", r.getString("r_kind"), "customer", r.getString("r_customer"),
                "correlation", r.getObject("r_correlation", UUID.class)), digest));
        body.put("shield", db.command.query("SELECT * FROM security.shield_summary(?)", (r, n) -> Map.of(
                "reason", r.getString("r_reason"), "count", r.getInt("r_count")), digest));
        return body;
    }

    @GetMapping(RISK)
    Map<String, Object> risk(HttpServletRequest request) {
        CustomerApi.noBody(request);
        String token = gate(request, "SECURITY_REVIEW", "RISK_QUEUE");
        byte[] digest = SessionStore.digest(token);
        var body = new LinkedHashMap<String, Object>();
        body.put("cases", riskReviews.queue(db.command, digest));
        var decisions = new LinkedHashMap<String, Object>();
        int[] open = {0};
        db.command.query("SELECT * FROM security.risk_summary(?)", (org.springframework.jdbc.core.RowCallbackHandler) r -> {
            decisions.put(r.getString("r_decision"), r.getInt("r_count"));
            open[0] = r.getInt("r_open");
        }, digest);
        body.put("last30Days", decisions);
        return body;
    }

    /** Release (post once) or reject (free the money) a held transfer. Needs a fresh code. Audited. */
    @PostMapping(RISK + "/{id}/decision")
    Map<String, Object> decideRisk(HttpServletRequest request, @PathVariable String id) {
        UUID caseId = CustomerApi.uuid(id);
        var data = CustomerApi.body(request, Set.of("decision"), Set.of());
        boolean release = switch (CustomerApi.text(data, "decision")) {
            case "RELEASE" -> true;
            case "REJECT" -> false;
            default -> throw new CustomerApi.Malformed();
        };
        String token = authorizedWrite(request);
        UUID trace = trace(request);
        switch (auth.authorize(token, "SECURITY_REVIEW", true, trace, "RISK_REVIEW")) {
            case "ALLOWED" -> { }
            case "DENIED" -> throw new Denied();
            case "STEP_UP_REQUIRED" -> throw new StepUpRequired();
            case "FACTOR_RESET_REQUIRED" -> throw new FactorResetRequired();
            default -> throw notStaff(request);
        }
        String outcome = db.command.queryForObject("SELECT security.decide_review(?,?,?,?)", String.class,
                SessionStore.digest(token), caseId, release, trace);
        return Map.of("outcome", outcome);
    }

    /** Approve or reject a PIN reset. Needs a fresh authenticator code. The reviewer never sees a PIN. */
    @PostMapping(SECURITY + "/recoveries/{id}/decision")
    Map<String, Object> decideRecovery(HttpServletRequest request, @PathVariable String id) {
        UUID recovery = CustomerApi.uuid(id);
        var data = CustomerApi.body(request, Set.of("decision"), Set.of());
        boolean approve = switch (CustomerApi.text(data, "decision")) {
            case "APPROVE" -> true;
            case "REJECT" -> false;
            default -> throw new CustomerApi.Malformed();
        };
        String token = authorizedWrite(request);
        UUID trace = trace(request);
        switch (auth.authorize(token, "SECURITY_REVIEW", true, trace, "PIN_RECOVERY")) {
            case "ALLOWED" -> { }
            case "DENIED" -> throw new Denied();
            case "STEP_UP_REQUIRED" -> throw new StepUpRequired();
            case "FACTOR_RESET_REQUIRED" -> throw new FactorResetRequired();
            default -> throw notStaff(request);
        }
        String outcome = db.command.queryForObject("SELECT security.decide_recovery(?,?,?,?,?)", String.class,
                SessionStore.digest(token), recovery, approve, null, trace);
        return Map.of("outcome", outcome);
    }

    @PostMapping(DECISION)
    Map<String, Object> decide(HttpServletRequest request, @PathVariable String key) {
        UUID requestKey = CustomerApi.uuid(key);
        var data = CustomerApi.body(request, Set.of("decision"), Set.of("reason"));
        String decision = CustomerApi.text(data, "decision");
        String reason = data.has("reason") ? CustomerApi.text(data, "reason") : null;
        boolean approve = switch (decision) {
            case "APPROVE" -> true;
            case "REJECT" -> false;
            default -> throw new CustomerApi.Malformed();
        };
        String token = authorizedWrite(request);
        switch (auth.authorize(token, "VERIFY_REVIEW", true, trace(request), "TIER3_REVIEW")) {
            case "ALLOWED" -> { }
            case "DENIED" -> throw new Denied();
            case "STEP_UP_REQUIRED" -> throw new StepUpRequired();
            case "FACTOR_RESET_REQUIRED" -> throw new FactorResetRequired();
            default -> throw notStaff(request);
        }
        return db.command.queryForObject("SELECT * FROM command.decide_review(?,?,?,?,?)", (row, n) -> {
            var body = new LinkedHashMap<String, Object>();
            body.put("tier", row.getString("r_tier"));
            body.put("outcome", row.getString("r_outcome"));
            body.put("reason", row.getString("r_reason"));
            body.put("replay", row.getBoolean("r_replay"));
            return body;
        }, SessionStore.digest(token), requestKey, approve, reason, trace(request));
    }

    @GetMapping(AUDIT)
    Map<String, Object> audit(HttpServletRequest request, @RequestParam(required = false) String before) {
        CustomerApi.noBody(request);
        var cursor = before(before);
        String token = gate(request, "AUDIT_READ", "STAFF_AUDIT");
        var items = new ArrayList<Map<String, Object>>(db.command.query(
                "SELECT * FROM command.audit_feed(?,?,50)", (row, n) -> {
                    var item = new LinkedHashMap<String, Object>();
                    item.put("at", row.getTimestamp("r_at").toInstant());
                    item.put("staff", row.getString("r_staff"));
                    item.put("operation", row.getString("r_operation"));
                    item.put("permission", row.getString("r_permission"));
                    item.put("target", row.getString("r_target"));
                    item.put("outcome", row.getString("r_outcome"));
                    item.put("reason", row.getString("r_reason"));
                    item.put("subject", row.getString("r_subject"));
                    return item;
                }, SessionStore.digest(token), cursor));
        var body = new LinkedHashMap<String, Object>();
        body.put("items", items);
        body.put("nextBefore", items.size() == 50 ? items.getLast().get("at") : null);
        return body;
    }

    // ---- errors ----------------------------------------------------------------------------------

    private static String zkState(Throwable error) {
        for (Throwable t = error; t != null; t = t.getCause()) {
            if (t instanceof java.sql.SQLException s && s.getSQLState() != null && s.getSQLState().startsWith("ZK")) {
                return s.getSQLState();
            }
        }
        return null;
    }

    @ExceptionHandler({CustomerApi.Unauthenticated.class, CustomerApi.NotFound.class, CustomerApi.Forbidden.class,
            CustomerApi.Malformed.class, CustomerApi.TooLarge.class, Denied.class, StepUpRequired.class,
            FactorResetRequired.class,
            StaffAuth.Failed.class, StaffAuth.Locked.class, PasswordScreen.Rejected.class, PasswordWork.Busy.class,
            IllegalArgumentException.class, IllegalStateException.class, DataAccessException.class,
            TransactionException.class})
    ResponseEntity<Map<String, Object>> error(RuntimeException error, HttpServletRequest request,
                                              HttpServletResponse response) {
        var body = new LinkedHashMap<String, Object>();
        int status;
        String code;
        String zk = zkState(error);
        if (zk != null) {
            switch (zk) {
                case "ZKAUT" -> { status = 401; code = "UNAUTHENTICATED"; }
                case "ZKDNY" -> { status = 403; code = "FORBIDDEN"; }
                case "ZKNFD" -> { status = 404; code = "NOT_FOUND"; }
                case "ZKCON" -> { status = 409; code = "CONFLICT"; }
                case "ZKDON" -> { status = 409; code = "ALREADY_DECIDED"; }
                default -> { status = 422; code = "INVALID_INPUT"; }
            }
        } else {
            switch (error) {
                case CustomerApi.Unauthenticated e -> { status = 401; code = "UNAUTHENTICATED"; }
                case CustomerApi.NotFound e -> { status = 404; code = "NOT_FOUND"; }
                case CustomerApi.Forbidden e -> { status = 403; code = "FORBIDDEN"; }
                case Denied e -> { status = 403; code = "FORBIDDEN"; }
                case StepUpRequired e -> { status = 403; code = "STEP_UP_REQUIRED"; }
                case FactorResetRequired e -> { status = 403; code = "FACTOR_RESET_REQUIRED"; }
                case CustomerApi.Malformed e -> { status = 400; code = "MALFORMED"; }
                case CustomerApi.TooLarge e -> { status = 413; code = "TOO_LARGE"; }
                case StaffAuth.Failed e -> { status = 401; code = "SIGN_IN_FAILED"; }
                case StaffAuth.Locked e -> {
                    status = 429;
                    code = "RATE_LIMITED";
                    body.put("retryAfterSeconds", e.seconds);
                    response.setHeader(HttpHeaders.RETRY_AFTER, Integer.toString(e.seconds));
                }
                case PasswordScreen.Rejected e -> {
                    status = 422;
                    code = "PASSWORD_REJECTED";
                    body.put("reason", e.reason().name());
                }
                case IllegalArgumentException e -> { status = 422; code = "INVALID_INPUT"; }
                default -> { status = 503; code = "UNAVAILABLE"; }
            }
        }
        body.put("code", code);
        body.put("retryable", status == 503 || status == 429);
        body.put("traceId", response.getHeader("X-Trace-Id"));
        if (status == 503) LOG.warn("Command request unavailable: {}", error.getClass().getSimpleName());
        return ResponseEntity.status(status).body(body);
    }
}
