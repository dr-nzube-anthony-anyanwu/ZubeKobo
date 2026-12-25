package ng.zubekobo.core;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.transaction.TransactionException;
import org.springframework.web.bind.annotation.*;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Registered customer access for the browser. Mobile clients will get a separate native chain
 * (docs/Mobile.md), so every rule here can stay browser-strict: exact origin, one-use sign-in
 * proofs, HttpOnly cookies and a session-bound CSRF proof on authenticated writes.
 */
@RestController
@ConditionalOnProperty(name = "zubekobo.customers.enabled", havingValue = "true")
class CustomerApi {
    private static final Logger LOG = LoggerFactory.getLogger(CustomerApi.class);
    private static final String BASE = "/api/v1/customer";
    private static final String PREAUTH = BASE + "/preauth";
    private static final String REGISTER = BASE + "/registrations";
    private static final String LOGIN = BASE + "/login";
    private static final String LOGOUT = BASE + "/logout";
    private static final String ACTIVITY = BASE + "/activity";
    private static final String ME = BASE + "/me";
    private static final String LIMITS = BASE + "/limits";
    private static final String VERIFICATION = BASE + "/verification";
    private static final String APPLICATIONS = BASE + "/verification-applications";
    private static final String HISTORY = VERIFICATION + "/history";
    private static final String NOTICE_READ = VERIFICATION + "/notices/{id}/read";
    private static final String INTENTS = BASE + "/transfer-intents";
    private static final String CONFIRM = INTENTS + "/{id}/confirm";
    private static final String PAYMENTS = BASE + "/payments";
    private static final String PAYMENT = PAYMENTS + "/{id}";
    private static final String BILLERS = BASE + "/billers";
    private static final String BILL_INTENTS = BASE + "/bill-intents";
    private static final String BILL_CONFIRM = BILL_INTENTS + "/{id}/confirm";
    private static final String BILLS = BASE + "/bills";
    private static final String BILL = BILLS + "/{id}";
    private static final String SAVINGS = BASE + "/savings";
    private static final String LOAN_QUOTES = BASE + "/loan-quotes";
    private static final String LOANS = BASE + "/loans";
    private static final String STATEMENT = BASE + "/statement";
    private static final String PERIOD = STATEMENT + "/period";
    private static final String RECIPIENTS = BASE + "/beneficiaries";
    private static final String INBOX = BASE + "/inbox";
    // Phase I: transaction approval and the Security Centre.
    private static final String SECURITY = BASE + "/security";
    private static final String[] SECURITY_WRITES = {SECURITY + "/reauth", SECURITY + "/pin", SECURITY + "/pin/change",
            SECURITY + "/recovery", SECURITY + "/freeze", SECURITY + "/unfreeze", SECURITY + "/sign-out-everywhere",
            SECURITY + "/sessions/*/revoke", SECURITY + "/passkeys/options", SECURITY + "/passkeys",
            SECURITY + "/passkeys/*/remove", SECURITY + "/approval-options"};
    // M4: transfers held for a risk review, and the monthly insights page.
    private static final String HOLDS = BASE + "/holds";
    private static final String INSIGHTS = BASE + "/insights";
    // "/" shows these pages only while the new customer pages (WebPages) are off; /classic always does.
    static final String CLASSIC = "/classic";
    private static final String[] PAGES = {"/", "/index.html", CLASSIC, "/account.css", "/account.js"};
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9_-]{43}");
    private static final JsonMapper JSON = JsonMapper.builder()
            .enable(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY, DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .build();

    record PreAuthIssued(String csrfToken, int expiresInSeconds) {
        @Override public String toString() { return "PreAuthIssued[redacted]"; }
    }
    record SignedIn(String csrfToken, Instant idleUntil, Instant absoluteUntil) {
        @Override public String toString() { return "SignedIn[redacted]"; }
    }
    // accountNumber: phase H, ten ASCII digits as a string (leading zeros kept). Shown only to its owner.
    record Wallet(String reference, String accountNumber, String currency, long postedKobo, long availableKobo) {}
    record Me(String displayName, String username, Wallet wallet, String csrfToken) {
        @Override public String toString() { return "Me[redacted]"; }
    }
    record Renewed(Instant idleUntil) {}

    static final class Unauthenticated extends RuntimeException {}
    static final class NotFound extends RuntimeException {}
    static final class Forbidden extends RuntimeException {}
    static final class Malformed extends RuntimeException {}
    static final class TooLarge extends RuntimeException {}
    static final class Limited extends RuntimeException {
        final int seconds;
        Limited(int seconds) { this.seconds = seconds; }
    }

    private final CustomerDatabase db;
    private final CustomerPreAuth preAuth;
    private final CustomerSessions sessions;
    private final CustomerSignup signup;
    private final VerifyService verify;
    private final RegisteredTransfers transfers;
    private final CustomerRecords records;
    private final org.springframework.beans.factory.ObjectProvider<BillService> bills;
    private final SavingsLoans money;
    private final SecretKeySpec csrfKey;
    private final TransactionSecurity security;
    private final CustomerLogin reauth;
    private final String sessionCookie;
    private final RiskEngine risk;
    private final RiskReviews reviews;
    private final Insights insights;

    CustomerApi(CustomerDatabase db, @Value("${zubekobo.customers.origin:loopback}") String origin,
                @Value("${zubekobo.customers.key:}") String configuredKey,
                org.springframework.beans.factory.ObjectProvider<BillService> bills, SavingsLoans money,
                @Value("${zubekobo.security.pin-pepper:}") String pepper,
                @Value("${zubekobo.security.pin-pepper-version:1}") int pepperVersion,
                @Value("${zubekobo.intelligence.enabled:false}") boolean intelligenceEnabled,
                @Value("${zubekobo.intelligence.url:http://127.0.0.1:8095}") String intelligenceUrl,
                @Value("${zubekobo.intelligence.key:}") String intelligenceKey) {
        this.bills = bills;
        this.money = money;
        byte[] key;
        if (configuredKey.isBlank()) {
            // Fine for one local process. A restart changes throttle tags and CSRF proofs, so pages
            // reload /me. Several instances need one shared configured key.
            key = new byte[32];
            new SecureRandom().nextBytes(key);
            LOG.info("Customer access uses a per-process key. Set zubekobo.customers.key for shared instances.");
        } else {
            key = Base64.getDecoder().decode(configuredKey.strip());
        }
        this.db = db;
        preAuth = "loopback".equals(origin) ? CustomerPreAuth.loopback() : new CustomerPreAuth(origin);
        sessionCookie = preAuth.isLoopback() ? "zk_customer" : "__Host-zk-customer";
        var throttle = new LoginThrottle(db.sql, key);
        sessions = new CustomerSessions(db.sql, new CustomerLogin(db.sql, throttle));
        signup = new CustomerSignup(db.sql, db.transactions, key);
        verify = new VerifyService(db);
        transfers = new RegisteredTransfers(db);
        records = new CustomerRecords(db);
        csrfKey = new SecretKeySpec(key, "HmacSHA256");
        security = new TransactionSecurity(db.sql, pepper, pepperVersion);
        reauth = new CustomerLogin(db.sql, throttle);
        var intelligence = IntelligenceClient.create(intelligenceEnabled, intelligenceUrl, intelligenceKey);
        risk = new RiskEngine(db.sql, intelligence);
        reviews = new RiskReviews(intelligence);
        insights = new Insights(records, intelligence);
        LOG.info(intelligence.isPresent() ? "Shield uses the intelligence service at {} with its rules as fallback."
                : "Shield uses its rules only (zubekobo.intelligence.enabled is off).", intelligenceUrl);
        if (!security.available()) {
            LOG.warn("No PIN pepper configured (zubekobo.security.pin-pepper): PIN setup and approvals fail closed.");
        }
    }

    // ---- security chains ---------------------------------------------------------------------

    @Bean
    @Order(3)
    static SecurityFilterChain customerRoutes(HttpSecurity http) {
        return http.securityMatcher(BASE + "/**")
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .logout(l -> l.disable())
                // CustomerPreAuth and the session-bound proof below replace Spring's token store.
                .csrf(c -> c.ignoringRequestMatchers(BASE + "/**"))
                .authorizeHttpRequests(r -> r
                        .requestMatchers(HttpMethod.POST, PREAUTH, REGISTER, LOGIN, LOGOUT, ACTIVITY, APPLICATIONS,
                                INTENTS, INTENTS + "/*/confirm", VERIFICATION + "/notices/*/read", BILL_INTENTS,
                                BILL_INTENTS + "/*/confirm", SAVINGS, SAVINGS + "/*/deposits", SAVINGS + "/*/withdrawals",
                                SAVINGS + "/*/close", LOAN_QUOTES, LOAN_QUOTES + "/*/accept", LOANS + "/*/repayments",
                                RECIPIENTS, RECIPIENTS + "/*/remove", INBOX + "/*/read", INBOX + "/read-all")
                                .permitAll()
                        .requestMatchers(HttpMethod.POST, SECURITY_WRITES).permitAll()
                        .requestMatchers(HttpMethod.POST, HOLDS + "/*/cancel").permitAll()
                        .requestMatchers(HttpMethod.GET, ME, LIMITS, VERIFICATION, HISTORY, PAYMENTS, PAYMENTS + "/*",
                                BILLERS, BILLS, BILLS + "/*", SAVINGS, SAVINGS + "/*/history", LOANS, STATEMENT, PERIOD,
                                RECIPIENTS, INBOX, SECURITY, HOLDS, INSIGHTS).permitAll()
                        .anyRequest().denyAll())
                .build();
    }

    @Bean
    @Order(4)
    static SecurityFilterChain customerPages(HttpSecurity http) {
        return http.securityMatcher(PAGES)
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .logout(l -> l.disable())
                .csrf(c -> c.disable()) // read-only: every other method is denied, so no token (or session) is needed
                .headers(h -> h.contentSecurityPolicy(c -> c.policyDirectives(
                        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; "
                        + "img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"))
                        // Only this page may ask for the camera, for the optional on-device selfie step.
                        .addHeaderWriter(new org.springframework.security.web.header.writers.StaticHeadersWriter(
                                "Permissions-Policy", "camera=(self), microphone=(), geolocation=()"))
                        .addHeaderWriter(WebPages.ISOLATION))
                .authorizeHttpRequests(r -> r.requestMatchers(HttpMethod.GET, PAGES).permitAll()
                        .anyRequest().denyAll())
                .build();
    }

    // ---- request checks ------------------------------------------------------------------------

    @ModelAttribute
    void checkRequest(HttpServletRequest request, HttpServletResponse response) {
        response.setHeader("X-Trace-Id", UUID.randomUUID().toString());
        response.setHeader("Cache-Control", "no-store");
        // M8.3: browser routes never accept the app's bearer tokens (T24). The app uses /api/v1/app.
        if (request.getHeader(HttpHeaders.AUTHORIZATION) != null) throw new Forbidden();
        String origin = preAuth.expectedOrigin(request);
        String host = origin.substring(origin.indexOf("://") + 3);
        if (!host.equals(request.getHeader("Host"))) throw new Forbidden();
        if ("POST".equals(request.getMethod())) {
            var origins = Collections.list(request.getHeaders("Origin"));
            if (origins.size() != 1 || !origin.equals(origins.getFirst())) throw new Forbidden();
        }
        // Only the payment history, the statements and (M4) the insights month accept query parameters.
        String path = request.getRequestURI();
        if (request.getQueryString() != null && !("GET".equals(request.getMethod())
                && (PAYMENTS.equals(path) || STATEMENT.equals(path) || PERIOD.equals(path) || INSIGHTS.equals(path)))) throw new Malformed();
    }

    static UUID uuid(String text) {
        try {
            UUID value = UUID.fromString(text);
            if (!value.toString().equalsIgnoreCase(text)) throw new Malformed();
            return value;
        } catch (IllegalArgumentException e) {
            throw new Malformed();
        }
    }

    private static String signedIn(String token) {
        if (token == null) throw new Unauthenticated();
        return token;
    }

    /**
     * M8.5: set only by NativeApi, after it has checked the phone's bearer token is a live session. A
     * request attribute cannot come from the client. With it, the web handlers below serve the app
     * unchanged: the same checks, services and answers, without the browser's cookie and CSRF proof.
     */
    static final String APP_TOKEN = "zk.app.token";

    private static String appToken(HttpServletRequest request) {
        return request.getAttribute(APP_TOKEN) instanceof String token ? token : null;
    }

    private String token(HttpServletRequest request) {
        String app = appToken(request);
        if (app != null) return app;
        String value = null;
        if (request.getCookies() != null) {
            for (var cookie : request.getCookies()) {
                if (!sessionCookie.equals(cookie.getName())) continue;
                if (value != null) return null;  // ambiguous: treat as signed out
                value = cookie.getValue();
            }
        }
        return value != null && TOKEN.matcher(value).matches() ? value : null;
    }

    private String csrf(String token) {
        try {
            var mac = Mac.getInstance("HmacSHA256");
            mac.init(csrfKey);
            mac.update("customer-csrf/v1/".getBytes(StandardCharsets.US_ASCII));
            return Base64.getUrlEncoder().withoutPadding()
                    .encodeToString(mac.doFinal(token.getBytes(StandardCharsets.US_ASCII)));
        } catch (GeneralSecurityException failure) {
            throw new IllegalStateException("Cannot derive CSRF proof", failure);
        }
    }

    // An authenticated write needs the session cookie plus exactly one matching proof header.
    private String authorizedWrite(HttpServletRequest request) {
        String app = appToken(request);
        if (app != null) return app;  // a bearer token is no ambient credential, so there is nothing to forge
        String token = token(request);
        var proofs = Collections.list(request.getHeaders("X-CSRF-Token"));
        if (token == null || proofs.size() != 1 || !MessageDigest.isEqual(
                csrf(token).getBytes(StandardCharsets.US_ASCII), proofs.getFirst().getBytes(StandardCharsets.US_ASCII))) {
            throw new Forbidden();
        }
        return token;
    }

    static void noBody(HttpServletRequest request) {
        if (request.getContentLengthLong() > 0 || request.getHeader("Transfer-Encoding") != null) {
            throw new Malformed();
        }
    }

    static JsonNode body(HttpServletRequest request, Set<String> required, Set<String> optional) {
        var data = bodyOf(request);
        int present = 0;
        for (String field : required) {
            if (!data.has(field)) throw new Malformed();
            present++;
        }
        for (String field : optional) {
            if (data.has(field)) present++;
        }
        if (data.size() != present) throw new Malformed();
        return data;
    }

    static JsonNode body(HttpServletRequest request, Set<String> fields) {
        return body(request, fields, Set.of());
    }

    static JsonNode bodyOf(HttpServletRequest request) {
        try {
            String type = request.getContentType();
            if (type == null || !MediaType.APPLICATION_JSON.includes(MediaType.parseMediaType(type))) {
                throw new Malformed();
            }
            byte[] raw = request.getInputStream().readNBytes(4097);
            if (raw.length > 4096) throw new TooLarge();
            var data = JSON.readTree(raw);
            if (data == null || !data.isObject()) throw new Malformed();
            return data;
        } catch (JacksonException | IOException | IllegalArgumentException e) {
            throw new Malformed();
        }
    }

    private static final Pattern ACCOUNT_NUMBER = Pattern.compile("[0-9]{10}");

    /** Exactly ten ASCII digits, as a string. No spaces, signs, exponents or other digit forms. */
    static String accountNumber(JsonNode data, String field) {
        String value = text(data, field);
        if (!ACCOUNT_NUMBER.matcher(value).matches()) throw new Malformed();
        return value;
    }

    static String text(JsonNode data, String field) {
        var node = data.get(field);
        if (node == null || !node.isString()) throw new Malformed();
        return node.asString();
    }

    private static InetAddress peer(HttpServletRequest request) {
        try {
            // A literal address, so no lookup. Behind a proxy this must become the trusted client address.
            return InetAddress.getByName(request.getRemoteAddr());
        } catch (IOException e) {
            throw new Forbidden();
        }
    }

    private ResponseCookie cookie(String name, String value, long seconds) {
        return ResponseCookie.from(name, value).httpOnly(true).secure(!preAuth.isLoopback())
                .sameSite("Strict").path(preAuth.isLoopback() ? BASE : "/").maxAge(seconds).build();
    }

    // ---- routes --------------------------------------------------------------------------------

    @PostMapping(PREAUTH)
    ResponseEntity<PreAuthIssued> preAuth(HttpServletRequest request) {
        noBody(request);
        var context = preAuth.issue();
        return ResponseEntity.status(201)
                .header(HttpHeaders.SET_COOKIE, cookie(preAuth.cookieName(), context.binding(), 300).toString())
                .body(new PreAuthIssued(context.proof(), 300));
    }

    @PostMapping(REGISTER)
    ResponseEntity<Map<String, Object>> register(HttpServletRequest request) {
        var data = body(request, Set.of("requestId", "username", "displayName", "password", "simulationAccepted"));
        String key = text(data, "requestId");
        UUID requestId;
        try {
            requestId = UUID.fromString(key);
        } catch (IllegalArgumentException e) {
            throw new Malformed();
        }
        if (!requestId.toString().equalsIgnoreCase(key) || !data.get("simulationAccepted").isBoolean()) {
            throw new Malformed();
        }
        int retry = preAuth.checkThen(request, () -> signup.register(peer(request), requestId,
                text(data, "username"), text(data, "displayName"), text(data, "password"),
                data.get("simulationAccepted").asBoolean()));
        if (retry > 0) throw new Limited(retry);
        // Generic on purpose: a taken username looks the same as a new account.
        return ResponseEntity.status(202).body(Map.of("status", "ACCEPTED"));
    }

    /**
     * M8.5: registration from the app. The same fields, screening, per-address budget and generic answer
     * as the web; the browser's pre-authentication proof guards against cross-site forms, which cannot
     * reach the app routes (they refuse Origin and Cookie headers).
     */
    ResponseEntity<Map<String, Object>> registerFromApp(HttpServletRequest request) {
        var data = body(request, Set.of("requestId", "username", "displayName", "password", "simulationAccepted"));
        UUID requestId = uuid(text(data, "requestId"));
        if (!data.get("simulationAccepted").isBoolean()) throw new Malformed();
        int retry = signup.register(peer(request), requestId, text(data, "username"), text(data, "displayName"),
                text(data, "password"), data.get("simulationAccepted").asBoolean());
        if (retry > 0) throw new Limited(retry);
        return ResponseEntity.status(202).body(Map.of("status", "ACCEPTED"));
    }

    @PostMapping(LOGIN)
    ResponseEntity<SignedIn> login(HttpServletRequest request) {
        var data = body(request, Set.of("username", "password"));
        String previous = token(request);
        var result = preAuth.checkThen(request, () ->
                sessions.login(peer(request), text(data, "username"), text(data, "password")));
        if (result.session() == null) {
            if (result.retryAfterSeconds() > 0) throw new Limited(result.retryAfterSeconds());
            throw new LoginFailed();
        }
        // Rotate: a fresh token every login, and the login this browser presented is ended.
        if (previous != null) sessions.logout(previous);
        var session = result.session();
        long seconds = Math.max(1, session.absoluteUntil().getEpochSecond() - Instant.now().getEpochSecond());
        labelSession(session.token(), request.getHeader("User-Agent"));
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookie(sessionCookie, session.token(), seconds).toString())
                .body(new SignedIn(csrf(session.token()), session.idleUntil(), session.absoluteUntil()));
    }

    /** The previous customer pages, kept reachable after the switch to the new pages at "/". */
    @GetMapping(CLASSIC)
    ResponseEntity<org.springframework.core.io.Resource> classic() {
        return ResponseEntity.ok().contentType(MediaType.TEXT_HTML)
                .body(new org.springframework.core.io.ClassPathResource("static/index.html"));
    }

    @GetMapping(ME)
    Me me(HttpServletRequest request) {
        noBody(request);
        String token = token(request);
        if (token == null) throw new Unauthenticated();
        var me = selfFor(token);
        if (me == null) throw new Unauthenticated();
        return new Me(me.displayName(), me.username(), me.wallet(), csrf(token));
    }

    /** Profile and wallet for any valid customer session, browser or app; null when it is not valid. */
    Me selfFor(String token) {
        var rows = db.sql.query("SELECT * FROM portal.customer_self(?)", (row, n) -> {
            long posted = row.getLong("posted_kobo");
            return new Me(row.getString("display_name"), row.getString("username"),
                    new Wallet(row.getString("wallet_reference"), null, row.getString("currency"), posted, posted), null);
        }, SessionStore.digest(token));
        if (rows.isEmpty()) return null;
        var me = rows.getFirst();
        // Available excludes money held for pending bill payments.
        long holds = transfers.limits(token).activeHoldsKobo();
        String number = records.ownNumber(token);
        var wallet = new Wallet(me.wallet().reference(), number, me.wallet().currency(), me.wallet().postedKobo(),
                Math.subtractExact(me.wallet().postedKobo(), holds));
        return new Me(me.displayName(), me.username(), wallet, null);
    }

    // ---- shared with the app routes (NativeApi, M8.3) ------------------------------------------------

    /** The one password check, so web and app sign-ins share each username's and address's limits. */
    CustomerLogin credentials() {
        return reauth;
    }

    RegisteredTransfers.Limits limitsFor(String token) {
        return transfers.limits(token);
    }

    /** The host this service answers for (127.0.0.1:8080 on loopback). */
    String expectedHost(HttpServletRequest request) {
        String origin = preAuth.expectedOrigin(request);
        return origin.substring(origin.indexOf("://") + 3);
    }

    void labelAs(String token, String label) {
        try {
            db.sql.queryForObject("SELECT security.label_session(?,?)::text", String.class, SessionStore.digest(token), label);
        } catch (DataAccessException ignored) {
            // A missing label only shows as "Unknown browser".
        }
    }

    @PostMapping(ACTIVITY)
    Renewed activity(HttpServletRequest request) {
        noBody(request);
        var deadline = sessions.renew(authorizedWrite(request));
        if (deadline == null) throw new Unauthenticated();
        return new Renewed(deadline);
    }

    @PostMapping(LOGOUT)
    ResponseEntity<Void> logout(HttpServletRequest request) {
        noBody(request);
        sessions.logout(authorizedWrite(request));
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie(sessionCookie, "", 0).toString())
                .build();
    }

    // ---- Verify and registered transfers (phase B) ------------------------------------------------

    @GetMapping(LIMITS)
    RegisteredTransfers.Limits limits(HttpServletRequest request) {
        noBody(request);
        return transfers.limits(signedIn(token(request)));
    }

    @GetMapping(VERIFICATION)
    VerifyService.Status verification(HttpServletRequest request) {
        noBody(request);
        return verify.status(signedIn(token(request)));
    }

    @PostMapping(APPLICATIONS)
    VerifyService.Result apply(HttpServletRequest request) {
        String token = authorizedWrite(request);
        // Only these fields. An image, document or tier field is refused as malformed. Either sample codes
        // (fixture, extraFixture) or typed practice details (practice), never both.
        var data = body(request, Set.of("requestId", "targetTier"), Set.of("fixture", "extraFixture", "practice"));
        UUID key = uuid(text(data, "requestId"));
        String target = text(data, "targetTier");
        if (data.has("practice")) {
            if (data.has("fixture") || data.has("extraFixture")) throw new Malformed();
            var practice = data.get("practice");
            if (!practice.isObject() || practice.size() > 4) throw new Malformed();
            var facts = new java.util.HashMap<String, String>();
            for (var field : practice.properties()) {
                if (!field.getValue().isString() || field.getValue().asString().length() > 40) throw new Malformed();
                facts.put(field.getKey(), field.getValue().asString());
            }
            return verify.applyTyped(token, key, target, facts);
        }
        if (!data.has("fixture")) throw new Malformed();
        String extra = data.has("extraFixture") ? text(data, "extraFixture") : null;
        return verify.apply(token, key, target, text(data, "fixture"), extra);
    }

    @GetMapping(HISTORY)
    VerifyService.History verificationHistory(HttpServletRequest request) {
        noBody(request);
        return verify.history(signedIn(token(request)));
    }

    @PostMapping(NOTICE_READ)
    ResponseEntity<Void> readNotice(@PathVariable String id, HttpServletRequest request) {
        noBody(request);
        verify.readNotice(authorizedWrite(request), uuid(id));
        return ResponseEntity.noContent().build();
    }

    @PostMapping(INTENTS)
    ResponseEntity<RegisteredTransfers.Review> review(HttpServletRequest request) {
        return reviewTransferFor(authorizedWrite(request), request);
    }

    /** Transfer review for any customer session, browser or app (M8.4): the same checks for both. */
    ResponseEntity<RegisteredTransfers.Review> reviewTransferFor(String token, HttpServletRequest request) {
        // Exactly one destination: the full wallet reference (current pages) or an account number (phase H).
        var data = body(request, Set.of("amountKobo"), Set.of("recipientReference", "recipientAccountNumber"));
        var amount = data.get("amountKobo");
        if (!amount.isIntegralNumber() || !amount.canConvertToLong()) throw new Malformed();
        if (data.has("recipientReference") == data.has("recipientAccountNumber")) throw new Malformed();
        if (data.has("recipientAccountNumber")) {
            var review = transfers.reviewByNumber(token, accountNumber(data, "recipientAccountNumber"), amount.asLong());
            if (review == null) throw new NotFound();
            return ResponseEntity.status(201).body(review);
        }
        return ResponseEntity.status(201).body(transfers.review(token, text(data, "recipientReference"), amount.asLong()));
    }

    @PostMapping(CONFIRM)
    ResponseEntity<RegisteredTransfers.Receipt> confirm(@PathVariable String id, HttpServletRequest request,
                                                        HttpServletResponse response) {
        var proof = proofOf(request);
        String token = authorizedWrite(request);
        return confirmTransferFor(token, id, preAuth.expectedOrigin(request), proof, request, response);
    }

    /**
     * Confirms a reviewed transfer with exactly one proof and one Idempotency-Key, for browser and app
     * sessions alike. The approval comes first, then Shield, then the ledger; a repeated key answers
     * with the first outcome (200) and never pays twice.
     */
    ResponseEntity<RegisteredTransfers.Receipt> confirmTransferFor(String token, String id, String origin,
            Map<String, Object> proof, HttpServletRequest request, HttpServletResponse response) {
        UUID requestKey = key(request);
        UUID intent = uuid(id);
        security.approve(token, origin, TransactionSecurity.Operation.TRANSFER, intent.toString(), proof);
        // M4 Shield: decide ALLOW or REVIEW from earlier activity before any money moves.
        var assessment = risk.assess(token, intent);
        var decision = transfers.confirm(token, intent, requestKey,
                UUID.fromString(response.getHeader("X-Trace-Id")), assessment);
        String state = decision.receipt().state();
        int status = decision.replay() ? 200 : "POSTED".equals(state) ? 201 : "HELD".equals(state) ? 202 : 422;
        return ResponseEntity.status(status).body(decision.receipt());
    }

    @GetMapping(PAYMENTS)
    RegisteredTransfers.Page payments(HttpServletRequest request) {
        noBody(request);
        String token = signedIn(token(request));
        request.getParameterMap().forEach((name, values) -> {
            if (values.length != 1 || !(name.equals("limit") || name.equals("cursor"))) throw new Malformed();
        });
        String limit = request.getParameter("limit");
        if (limit != null && !limit.matches("[1-9]|[1-4][0-9]|50")) throw new Malformed();
        return transfers.history(token, request.getParameter("cursor"), limit == null ? 20 : Integer.parseInt(limit));
    }

    @GetMapping(PAYMENT)
    RegisteredTransfers.Receipt payment(@PathVariable String id, HttpServletRequest request) {
        noBody(request);
        return transfers.receipt(signedIn(token(request)), uuid(id));
    }

    // ---- bill payments (phase D) ------------------------------------------------------------------

    private BillService billService() {
        var service = bills.getIfAvailable();
        if (service == null) throw new NotFound();  // bills are off unless zubekobo.bills.enabled=true
        return service;
    }

    @GetMapping(BILLERS)
    BillService.Catalogue billers(HttpServletRequest request) {
        noBody(request);
        signedIn(token(request));
        return billService().catalogue();
    }

    /** The fictional meters, for any signed-in session (the caller checks the session). */
    BillService.Catalogue billersFor() {
        return billService().catalogue();
    }

    @PostMapping(BILL_INTENTS)
    ResponseEntity<BillService.Review> reviewBill(HttpServletRequest request) {
        return reviewBillFor(authorizedWrite(request), request);
    }

    ResponseEntity<BillService.Review> reviewBillFor(String token, HttpServletRequest request) {
        var data = body(request, Set.of("meterNumber", "amountKobo"));
        var amount = data.get("amountKobo");
        if (!amount.isIntegralNumber() || !amount.canConvertToLong()) throw new Malformed();
        return ResponseEntity.status(201).body(billService().review(token, text(data, "meterNumber"), amount.asLong()));
    }

    @PostMapping(BILL_CONFIRM)
    ResponseEntity<BillService.Receipt> confirmBill(@PathVariable String id, HttpServletRequest request,
                                                    HttpServletResponse response) {
        var proof = proofOf(request);
        String token = authorizedWrite(request);
        return confirmBillFor(token, id, preAuth.expectedOrigin(request), proof, request, response);
    }

    ResponseEntity<BillService.Receipt> confirmBillFor(String token, String id, String origin, Map<String, Object> proof,
                                                       HttpServletRequest request, HttpServletResponse response) {
        var service = billService();
        UUID requestKey = key(request);
        UUID intent = uuid(id);
        security.approve(token, origin, TransactionSecurity.Operation.BILL, intent.toString(), proof);
        var decision = service.confirm(token, intent, requestKey, UUID.fromString(response.getHeader("X-Trace-Id")));
        if (!decision.replay()) {
            security.observe(token, TransactionSecurity.Operation.BILL, decision.receipt().amountKobo(), decision.receipt().meterNumber());
        }
        int status = decision.replay() ? 200 : switch (decision.receipt().state()) {
            case "POSTED" -> 201;
            case "PENDING" -> 202;
            case "DECLINED" -> 422;
            default -> 200;  // FAILED: a definitive provider failure, hold released
        };
        return ResponseEntity.status(status).body(decision.receipt());
    }

    @GetMapping(BILLS)
    BillService.Page billList(HttpServletRequest request) {
        noBody(request);
        return billService().list(signedIn(token(request)));
    }

    @GetMapping(BILL)
    BillService.Receipt bill(@PathVariable String id, HttpServletRequest request) {
        noBody(request);
        return billFor(signedIn(token(request)), id);
    }

    BillService.Receipt billFor(String token, String id) {
        return billService().receipt(token, uuid(id));
    }

    // ---- savings and loans (phase E) -----------------------------------------------------------------

    /** The optional proof body of an approval-protected request: nothing, {pin} or {passkey}. */
    private static Map<String, Object> proofOf(HttpServletRequest request) {
        if (request.getContentLengthLong() <= 0 && request.getHeader("Transfer-Encoding") == null) return Map.of();
        return TransactionSecurity.proof(body(request, Set.of(), Set.of("pin", "passkey")));
    }

    private String approve(String token, HttpServletRequest request, TransactionSecurity.Operation operation,
                           String subject, Map<String, Object> proof) {
        // The phone approves with the PIN only: passkeys are bound to the website's origin.
        if (appToken(request) != null && proof.containsKey("passkey")) throw new Malformed();
        return security.approve(token, preAuth.expectedOrigin(request), operation, subject, proof);
    }

    private static UUID key(HttpServletRequest request) {
        var keys = Collections.list(request.getHeaders("Idempotency-Key"));
        if (keys.size() != 1) throw new Malformed();
        return uuid(keys.getFirst());
    }

    private static long kobo(JsonNode data, String field) {
        var amount = data.get(field);
        if (amount == null || !amount.isIntegralNumber() || !amount.canConvertToLong()) throw new Malformed();
        return amount.asLong();
    }

    @GetMapping(SAVINGS)
    SavingsLoans.Goals goals(HttpServletRequest request) {
        noBody(request);
        return goalsFor(signedIn(token(request)));
    }

    /** Shared with the app routes. */
    SavingsLoans.Goals goalsFor(String token) {
        return money.goals(token);
    }

    @PostMapping(SAVINGS)
    ResponseEntity<Map<String, Object>> createGoal(HttpServletRequest request) {
        String token = authorizedWrite(request);
        var data = body(request, Set.of("name", "targetKobo"), Set.of("targetDate"));
        java.time.LocalDate date = null;
        if (data.has("targetDate") && !data.get("targetDate").isNull()) {
            try {
                date = java.time.LocalDate.parse(text(data, "targetDate"));
            } catch (java.time.format.DateTimeParseException e) {
                throw new Malformed();
            }
        }
        UUID id = money.createGoal(token, text(data, "name"), kobo(data, "targetKobo"), date);
        return ResponseEntity.status(201).body(Map.of("id", id));
    }

    @PostMapping(SAVINGS + "/{id}/{direction}")
    ResponseEntity<Map<String, Object>> moveSavings(@PathVariable String id, @PathVariable String direction,
                                                    HttpServletRequest request) {
        String token = authorizedWrite(request);
        if ("close".equals(direction)) {
            noBody(request);
            money.closeGoal(token, uuid(id));
            return ResponseEntity.ok(Map.of("status", "CLOSED"));
        }
        if (!"deposits".equals(direction) && !"withdrawals".equals(direction)) throw new NotFound();
        var data = body(request, Set.of("amountKobo"), Set.of("pin", "passkey"));
        long amount = kobo(data, "amountKobo");
        UUID goal = uuid(id);
        boolean deposit = "deposits".equals(direction);
        var operation = deposit ? TransactionSecurity.Operation.SAVINGS_DEPOSIT : TransactionSecurity.Operation.SAVINGS_WITHDRAWAL;
        approve(token, request, operation, goal + ":" + amount, TransactionSecurity.proof(data));
        var result = money.moveSavings(token, goal, key(request), amount, deposit);
        if (!result.replay()) security.observe(token, operation, amount, goal.toString());
        return ResponseEntity.status(result.replay() ? 200 : 201).body(Map.of("movementId", result.id()));
    }

    @GetMapping(SAVINGS + "/{id}/history")
    SavingsLoans.History goalHistory(@PathVariable String id, HttpServletRequest request) {
        noBody(request);
        return money.goalHistory(signedIn(token(request)), uuid(id));
    }

    @PostMapping(LOAN_QUOTES)
    ResponseEntity<SavingsLoans.Quote> loanQuote(HttpServletRequest request) {
        String token = authorizedWrite(request);
        var data = body(request, Set.of("principalKobo", "months"));
        var months = data.get("months");
        if (!months.isInt()) throw new Malformed();
        return ResponseEntity.status(201).body(money.quote(token, kobo(data, "principalKobo"), months.asInt()));
    }

    @PostMapping(LOAN_QUOTES + "/{id}/accept")
    ResponseEntity<Map<String, Object>> acceptLoan(@PathVariable String id, HttpServletRequest request) {
        var proof = proofOf(request);
        String token = authorizedWrite(request);
        UUID quote = uuid(id);
        approve(token, request, TransactionSecurity.Operation.LOAN_ACCEPT, quote.toString(), proof);
        var result = money.accept(token, quote, key(request));
        if (!result.replay()) security.observe(token, TransactionSecurity.Operation.LOAN_ACCEPT, 0, quote.toString());
        return ResponseEntity.status(result.replay() ? 200 : 201).body(Map.of("loanId", result.id()));
    }

    @GetMapping(LOANS)
    SavingsLoans.Loans loans(HttpServletRequest request) {
        noBody(request);
        return money.loans(signedIn(token(request)));
    }

    @PostMapping(LOANS + "/{id}/repayments")
    ResponseEntity<Map<String, Object>> repay(@PathVariable String id, HttpServletRequest request) {
        String token = authorizedWrite(request);
        var data = body(request, Set.of("amountKobo"), Set.of("pin", "passkey"));
        long amount = kobo(data, "amountKobo");
        UUID loan = uuid(id);
        approve(token, request, TransactionSecurity.Operation.LOAN_REPAY, loan + ":" + amount, TransactionSecurity.proof(data));
        var result = money.repay(token, loan, key(request), amount);
        if (!result.replay()) security.observe(token, TransactionSecurity.Operation.LOAN_REPAY, amount, loan.toString());
        return ResponseEntity.status(result.replay() ? 200 : 201).body(Map.of("movementId", result.id()));
    }

    // ---- M4: held transfers and insights ---------------------------------------------------------------

    @GetMapping(HOLDS)
    Map<String, Object> holds(HttpServletRequest request) {
        noBody(request);
        String token = signedIn(token(request));
        return Map.of("items", reviews.customerHolds(db.sql, transfers, token));
    }

    /** The customer cancels their own held transfer; the reserved money becomes available again. */
    @PostMapping(HOLDS + "/{id}/cancel")
    Map<String, Object> cancelHold(@PathVariable String id, HttpServletRequest request, HttpServletResponse response) {
        noBody(request);
        String token = authorizedWrite(request);
        String state = db.sql.queryForObject("SELECT security.cancel_review(?,?,?)", String.class,
                SessionStore.digest(token), uuid(id), UUID.fromString(response.getHeader("X-Trace-Id")));
        if (!"CANCELLED".equals(state)) throw new TransactionSecurity.Refused(409, "ALREADY_DECIDED");
        return Map.of("state", state);
    }

    @GetMapping(INSIGHTS)
    Map<String, Object> insights(HttpServletRequest request) {
        noBody(request);
        return insightsFor(signedIn(token(request)), request);
    }

    /** One month of insights for any valid session; the month parameter is checked here for web and app alike. */
    Map<String, Object> insightsFor(String token, HttpServletRequest request) {
        var params = request.getParameterMap();
        if (params.keySet().stream().anyMatch(k -> !"month".equals(k))) throw new Malformed();
        var thisMonth = java.time.YearMonth.now(CustomerRecords.LAGOS);
        java.time.YearMonth month = thisMonth;
        String raw = request.getParameter("month");
        if (raw != null) {
            if (!raw.matches("[0-9]{4}-[0-9]{2}")) throw new Malformed();
            try {
                month = java.time.YearMonth.parse(raw);
            } catch (java.time.format.DateTimeParseException e) {
                throw new Malformed();
            }
            if (month.isAfter(thisMonth) || month.isBefore(thisMonth.minusMonths(12))) throw new Malformed();
        }
        return insights.month(db.sql, token, month);
    }

    // ---- Security Centre and transaction approval (phase I) ------------------------------------------

    private void labelSession(String token, String agent) {
        try {
            db.sql.queryForObject("SELECT security.label_session(?,?)::text", String.class, SessionStore.digest(token), deviceLabel(agent));
        } catch (DataAccessException ignored) {
            // A missing label only shows as "Unknown browser".
        }
    }

    /** "Chrome on Windows" from the browser's own description. Never stored in full. */
    static String deviceLabel(String agent) {
        if (agent == null) return "Unknown browser";
        String browser = agent.contains("Edg/") ? "Edge" : agent.contains("OPR/") ? "Opera" : agent.contains("Firefox/") ? "Firefox"
                : agent.contains("Chrome/") ? "Chrome" : agent.contains("Safari/") ? "Safari" : "Browser";
        String system = agent.contains("Windows") ? "Windows" : agent.contains("Android") ? "Android"
                : agent.contains("iPhone") || agent.contains("iPad") ? "iOS" : agent.contains("Mac OS X") ? "macOS"
                : agent.contains("Linux") ? "Linux" : "an unknown system";
        return browser + " on " + system;
    }

    @GetMapping(SECURITY)
    Map<String, Object> securityCentre(HttpServletRequest request) {
        noBody(request);
        String token = signedIn(token(request));
        byte[] digest = SessionStore.digest(token);
        var status = security.status(token);
        var body = new LinkedHashMap<String, Object>();
        body.put("pinSet", status.pinSet());
        body.put("credentialVersion", status.credentialVersion());
        body.put("frozen", status.frozenAt() != null);
        body.put("frozenAt", status.frozenAt());
        body.put("lockedUntil", status.lockedUntil() == java.time.Instant.MAX ? null : status.lockedUntil());
        body.put("recoveryRequired", status.lockedUntil() == java.time.Instant.MAX);
        body.put("failures", status.failures());
        body.put("reauthenticated", status.fresh());
        body.put("resetAllowed", status.resetAllowed());
        body.put("recovery", status.recovery());
        body.put("pinAvailable", security.available());
        body.put("passkeysAvailable", preAuth.expectedOrigin(request).startsWith("http://localhost:"));
        body.put("passkeys", db.sql.query("SELECT * FROM security.passkeys(?)", (r, n) -> Map.of("id", r.getObject("r_id", UUID.class),
                "label", r.getString("r_label"), "createdAt", r.getTimestamp("r_created").toInstant(),
                "lastUsedAt", r.getTimestamp("r_last_used") == null ? "" : r.getTimestamp("r_last_used").toInstant().toString()), digest));
        body.put("sessions", db.sql.query("SELECT * FROM security.sessions(?)", (r, n) -> Map.of("id", r.getObject("r_id", UUID.class),
                "label", r.getString("r_label"), "signedInAt", r.getTimestamp("r_issued").toInstant(),
                "activeUntil", r.getTimestamp("r_active_until").toInstant(), "current", r.getBoolean("r_current")), digest));
        body.put("events", db.sql.query("SELECT * FROM security.events(?, 30)", (r, n) -> {
            var e = new LinkedHashMap<String, Object>();
            e.put("id", r.getObject("r_id", UUID.class));
            e.put("kind", r.getString("r_kind"));
            e.put("alert", r.getBoolean("r_alert"));
            e.put("detail", r.getString("r_detail"));
            e.put("at", r.getTimestamp("r_at").toInstant());
            return e;
        }, digest));
        return body;
    }

    /** A fresh password check for this session (five minutes), before changing security settings. */
    @PostMapping(SECURITY + "/reauth")
    Map<String, Object> reauthenticate(HttpServletRequest request) {
        var data = body(request, Set.of("password"));
        String token = authorizedWrite(request);
        String username = db.sql.queryForObject("SELECT username FROM portal.customer_self(?)", String.class, SessionStore.digest(token));
        var result = reauth.verify(peer(request), username, text(data, "password"));
        if (result.retryAfterSeconds() > 0) throw new Limited(result.retryAfterSeconds());
        if (result.customerId() == null) throw new TransactionSecurity.Refused(403, "REAUTH_FAILED");
        security.reauthenticated(token);
        return Map.of("reauthenticated", true);
    }

    @PostMapping(SECURITY + "/pin")
    ResponseEntity<Map<String, Object>> createPin(HttpServletRequest request) {
        var data = body(request, Set.of("pin"));
        String token = authorizedWrite(request);
        security.setPin(token, text(data, "pin"));
        return ResponseEntity.status(201).body(Map.of("pinSet", true));
    }

    @PostMapping(SECURITY + "/pin/change")
    Map<String, Object> changePin(HttpServletRequest request) {
        var data = body(request, Set.of("currentPin", "newPin"));
        String token = authorizedWrite(request);
        security.changePin(token, text(data, "currentPin"), text(data, "newPin"));
        return Map.of("pinSet", true);
    }

    @PostMapping(SECURITY + "/recovery")
    Map<String, Object> requestRecovery(HttpServletRequest request) {
        noBody(request);
        String token = authorizedWrite(request);
        return Map.of("recovery", db.sql.queryForObject("SELECT security.request_recovery(?)", String.class, SessionStore.digest(token)));
    }

    @PostMapping(SECURITY + "/freeze")
    Map<String, Object> freeze(HttpServletRequest request) {
        noBody(request);
        String token = authorizedWrite(request);
        db.sql.queryForObject("SELECT security.freeze(?)::text", String.class, SessionStore.digest(token));
        return Map.of("frozen", true);
    }

    @PostMapping(SECURITY + "/unfreeze")
    Map<String, Object> unfreeze(HttpServletRequest request) {
        var proof = proofOf(request);
        String token = authorizedWrite(request);
        if (!security.status(token).fresh()) throw new TransactionSecurity.Refused(403, "REAUTH_REQUIRED");
        approve(token, request, TransactionSecurity.Operation.UNFREEZE, "unfreeze", proof);
        db.sql.queryForObject("SELECT security.unfreeze(?)::text", String.class, SessionStore.digest(token));
        return Map.of("frozen", false);
    }

    @PostMapping(SECURITY + "/sign-out-everywhere")
    ResponseEntity<Void> signOutEverywhere(HttpServletRequest request) {
        noBody(request);
        String token = authorizedWrite(request);
        db.sql.queryForObject("SELECT security.sign_out_everywhere(?)::text", String.class, SessionStore.digest(token));
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie(sessionCookie, "", 0).toString()).build();
    }

    @PostMapping(SECURITY + "/sessions/{id}/revoke")
    ResponseEntity<Void> revokeSession(@PathVariable String id, HttpServletRequest request) {
        noBody(request);
        String token = authorizedWrite(request);
        if (!Boolean.TRUE.equals(db.sql.queryForObject("SELECT security.revoke_session(?,?)", Boolean.class,
                SessionStore.digest(token), uuid(id)))) throw new NotFound();
        return ResponseEntity.noContent().build();
    }

    @PostMapping(SECURITY + "/passkeys/options")
    Map<String, Object> passkeyOptions(HttpServletRequest request) {
        var data = body(request, Set.of("pin"));
        String token = authorizedWrite(request);
        var self = db.sql.queryForMap("SELECT username, display_name FROM portal.customer_self(?)", SessionStore.digest(token));
        return security.registrationOptions(token, preAuth.expectedOrigin(request), (String) self.get("username"),
                (String) self.get("display_name"), TransactionSecurity.proof(data));
    }

    @PostMapping(SECURITY + "/passkeys")
    ResponseEntity<Map<String, Object>> addPasskey(HttpServletRequest request) {
        var data = bodyOfLarge(request);
        if (!data.has("challengeId") || !data.has("label") || !data.has("credential") || data.size() != 3) throw new Malformed();
        String token = authorizedWrite(request);
        UUID id = security.register(token, preAuth.expectedOrigin(request), uuid(text(data, "challengeId")),
                text(data, "label"), data.get("credential"));
        return ResponseEntity.status(201).body(Map.of("id", id));
    }

    @PostMapping(SECURITY + "/passkeys/{id}/remove")
    ResponseEntity<Void> removePasskey(@PathVariable String id, HttpServletRequest request) {
        noBody(request);
        String token = authorizedWrite(request);
        if (!Boolean.TRUE.equals(db.sql.queryForObject("SELECT security.revoke_passkey(?,?)", Boolean.class,
                SessionStore.digest(token), uuid(id)))) throw new NotFound();
        return ResponseEntity.noContent().build();
    }

    /** Passkey challenge for one action; the confirm request must describe the same action. */
    @PostMapping(SECURITY + "/approval-options")
    Map<String, Object> approvalOptions(HttpServletRequest request) {
        var data = body(request, Set.of("operation", "subject"));
        String token = authorizedWrite(request);
        TransactionSecurity.Operation operation;
        try {
            operation = TransactionSecurity.Operation.valueOf(text(data, "operation"));
        } catch (IllegalArgumentException e) {
            throw new Malformed();
        }
        String subject = text(data, "subject");
        if (subject.length() > 120 || operation == TransactionSecurity.Operation.PASSKEY_ADD
                || operation == TransactionSecurity.Operation.PIN_CHANGE) throw new Malformed();
        return security.approvalOptions(token, preAuth.expectedOrigin(request), operation, subject);
    }

    // WebAuthn responses are larger than ordinary customer bodies; 16 KiB at most.
    private static JsonNode bodyOfLarge(HttpServletRequest request) {
        try {
            String type = request.getContentType();
            if (type == null || !MediaType.APPLICATION_JSON.includes(MediaType.parseMediaType(type))) throw new Malformed();
            byte[] raw = request.getInputStream().readNBytes(16385);
            if (raw.length > 16384) throw new TooLarge();
            var data = JSON.readTree(raw);
            if (data == null || !data.isObject()) throw new Malformed();
            return data;
        } catch (java.io.IOException e) {
            throw new Malformed();
        }
    }

    // ---- statement, saved recipients and inbox (phase G) -------------------------------------------

    private static java.util.Map<String, String> query(HttpServletRequest request, Set<String> allowed) {
        var values = new java.util.HashMap<String, String>();
        request.getParameterMap().forEach((name, given) -> {
            if (given.length != 1 || !allowed.contains(name)) throw new Malformed();
            values.put(name, given[0]);
        });
        return values;
    }

    private static java.time.LocalDate day(String text) {
        if (text == null) return null;
        try {
            return java.time.LocalDate.parse(text);
        } catch (java.time.format.DateTimeParseException e) {
            throw new Malformed();
        }
    }

    @GetMapping(STATEMENT)
    CustomerRecords.Page statement(HttpServletRequest request) {
        noBody(request);
        return statementFor(signedIn(token(request)), request);
    }

    /** A statement page for any valid session; filters are checked here for web and app alike. */
    CustomerRecords.Page statementFor(String token, HttpServletRequest request) {
        var q = query(request, Set.of("cursor", "limit", "group", "from", "to", "q"));
        String limit = q.get("limit");
        if (limit != null && !limit.matches("[1-9]|[1-4][0-9]|50")) throw new Malformed();
        String group = q.get("group");
        if (group != null && !Set.of("TRANSFERS", "BILLS", "SAVINGS", "LOANS").contains(group)) throw new Malformed();
        return records.statement(token, q.get("cursor"), group, day(q.get("from")), day(q.get("to")), q.get("q"),
                limit == null ? 20 : Integer.parseInt(limit));
    }

    @GetMapping(PERIOD)
    CustomerRecords.Period period(HttpServletRequest request) {
        noBody(request);
        String token = signedIn(token(request));
        var q = query(request, Set.of("from", "to"));
        var from = day(q.get("from"));
        var to = day(q.get("to"));
        if (from == null || to == null) throw new Malformed();
        return records.period(token, from, to);
    }

    @GetMapping(RECIPIENTS)
    Map<String, Object> recipients(HttpServletRequest request) {
        noBody(request);
        return recipientsFor(signedIn(token(request)));
    }

    Map<String, Object> recipientsFor(String token) {
        return Map.of("items", records.recipients(token));
    }

    @PostMapping(RECIPIENTS)
    ResponseEntity<Map<String, Object>> saveRecipient(HttpServletRequest request) {
        var data = body(request, Set.of("nickname"), Set.of("reference", "accountNumber", "pin", "passkey"));
        if (data.has("reference") == data.has("accountNumber")) throw new Malformed();
        String token = authorizedWrite(request);
        // A trusted-recipient change needs its own approval. It never authorizes a payment.
        String target = data.has("accountNumber") ? "number:" + accountNumber(data, "accountNumber") : "reference:" + text(data, "reference");
        approve(token, request, TransactionSecurity.Operation.RECIPIENT_SAVE, target, TransactionSecurity.proof(data));
        var saved = data.has("accountNumber")
                ? records.saveByNumber(token, key(request), accountNumber(data, "accountNumber"), text(data, "nickname"))
                : records.save(token, key(request), text(data, "reference"), text(data, "nickname"));
        if (saved == null) throw new NotFound();
        return ResponseEntity.status(saved.replay() ? 200 : 201).body(Map.of("id", saved.id()));
    }

    @PostMapping(RECIPIENTS + "/{id}/remove")
    ResponseEntity<Void> removeRecipient(@PathVariable String id, HttpServletRequest request) {
        noBody(request);
        records.remove(authorizedWrite(request), uuid(id));
        return ResponseEntity.noContent().build();
    }

    @GetMapping(INBOX)
    CustomerRecords.Inbox inbox(HttpServletRequest request) {
        noBody(request);
        return records.inbox(signedIn(token(request)));
    }

    @PostMapping(INBOX + "/{id}/read")
    ResponseEntity<Void> readMessage(@PathVariable String id, HttpServletRequest request) {
        noBody(request);
        if ("read-all".equals(id)) throw new Malformed();
        records.read(authorizedWrite(request), uuid(id));
        return ResponseEntity.noContent().build();
    }

    @PostMapping(INBOX + "/read-all")
    Map<String, Object> readAll(HttpServletRequest request) {
        noBody(request);
        return Map.of("changed", records.readAll(authorizedWrite(request)));
    }

    // ---- errors --------------------------------------------------------------------------------

    static final class LoginFailed extends RuntimeException {}

    // Business errors raised by the verify and payments functions carry ZK* SQLSTATE codes.
    private static String zkState(Throwable error) {
        for (Throwable t = error; t != null; t = t.getCause()) {
            if (t instanceof java.sql.SQLException sql && sql.getSQLState() != null
                    && sql.getSQLState().startsWith("ZK")) return sql.getSQLState();
        }
        return null;
    }

    @ExceptionHandler(TransactionSecurity.Refused.class)
    ResponseEntity<Map<String, Object>> refused(TransactionSecurity.Refused refused, HttpServletResponse response) {
        var body = new LinkedHashMap<String, Object>();
        body.put("code", refused.code);
        body.put("retryable", refused.status == 503);
        body.put("traceId", response.getHeader("X-Trace-Id"));
        body.putAll(refused.extra);
        return ResponseEntity.status(refused.status).body(body);
    }

    @ExceptionHandler({Unauthenticated.class, NotFound.class, Forbidden.class, CustomerPreAuth.Forbidden.class,
            Malformed.class, TooLarge.class, Limited.class, LoginFailed.class, PasswordScreen.Rejected.class,
            RegisteredTransfers.IntentExpired.class, SavingsLoans.Ineligible.class, IllegalArgumentException.class, IllegalStateException.class,
            PasswordWork.Busy.class, DataAccessException.class, TransactionException.class})
    ResponseEntity<Map<String, Object>> error(RuntimeException error, HttpServletResponse response) {
        var body = new LinkedHashMap<String, Object>();
        int status;
        String code;
        String zk = zkState(error);
        if (zk != null) {
            switch (zk) {
                case "ZKAUT" -> { status = 401; code = "UNAUTHENTICATED"; }
                case "ZKNFD" -> { status = 404; code = "NOT_FOUND"; }
                case "ZKCON" -> { status = 409; code = "KEY_CONFLICT"; }
                case "ZKOPN" -> { status = 409; code = "APPLICATION_OPEN"; }
                case "ZKSLF" -> { status = 422; code = "SELF_TRANSFER"; }
                case "ZKLIM" -> { status = 429; code = "RATE_LIMITED"; }
                case "ZKFND" -> { status = 422; code = "INSUFFICIENT_FUNDS"; }
                case "ZKCLS" -> { status = 422; code = "NOT_AVAILABLE"; }
                case "ZKEMP" -> { status = 422; code = "GOAL_NOT_EMPTY"; }
                case "ZKOVR" -> { status = 422; code = "OVERPAYMENT"; }
                case "ZKOUT" -> { status = 409; code = "LOAN_OUTSTANDING"; }
                case "ZKTIR" -> { status = 422; code = "TIER_REQUIRED"; }
                case "ZKEXP" -> { status = 422; code = "INTENT_EXPIRED"; }
                case "ZKNUM" -> { status = 503; code = "UNAVAILABLE"; }
                case "ZKRAU" -> { status = 403; code = "REAUTH_REQUIRED"; }
                case "ZKDON" -> { status = 409; code = "ALREADY_DECIDED"; }
                default -> { status = 422; code = "INVALID_INPUT"; }
            }
            body.put("code", code);
            body.put("retryable", false);
            body.put("traceId", response.getHeader("X-Trace-Id"));
            return ResponseEntity.status(status).body(body);
        }
        switch (error) {
            case Unauthenticated e -> { status = 401; code = "UNAUTHENTICATED"; }
            case NotFound e -> { status = 404; code = "NOT_FOUND"; }
            case RegisteredTransfers.IntentExpired e -> { status = 422; code = "INTENT_EXPIRED"; }
            case SavingsLoans.Ineligible e -> {
                status = 422;
                code = "LOAN_INELIGIBLE";
                body.put("reason", e.reason);
            }
            case LoginFailed e -> { status = 401; code = "LOGIN_FAILED"; }
            case Forbidden e -> { status = 403; code = "FORBIDDEN"; }
            case CustomerPreAuth.Forbidden e -> { status = 403; code = "FORBIDDEN"; }
            case Malformed e -> { status = 400; code = "MALFORMED"; }
            case TooLarge e -> { status = 413; code = "TOO_LARGE"; }
            case Limited e -> {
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
        body.put("code", code);
        body.put("retryable", status == 503 || status == 429);
        body.put("traceId", response.getHeader("X-Trace-Id"));
        if (status == 503) LOG.warn("Customer request unavailable: {}", error.getClass().getSimpleName());
        return ResponseEntity.status(status).body(body);
    }
}
