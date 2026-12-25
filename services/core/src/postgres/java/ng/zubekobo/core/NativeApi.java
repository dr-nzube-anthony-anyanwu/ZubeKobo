package ng.zubekobo.core;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.net.InetAddress;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * M8.3: the mobile app's own routes (docs/Mobile.md). A phone signs in once and then sends
 * {@code Authorization: Bearer} with a 15-minute access token, renewing it with a single-use 30-day
 * refresh token. These routes refuse cookies, Origin headers and CSRF proofs, so a browser cannot use
 * them, and the browser routes refuse bearer tokens. An access token is an ordinary customer session,
 * so every read reuses the web's Java logic and every session control (sign out everywhere, revoke,
 * password change) applies to phones too. Off unless zubekobo.app.enabled=true. M8.4 adds transfers and
 * bills, confirmed with the transaction PIN through the same approval, Shield, limits and ledger code.
 * M8.5 serves the rest of the website (Verify, receipts, savings, loans, held transfers, recipients, inbox,
 * statements, the Security Centre without passkeys, and registration) through the web's own handlers.
 */
@RestController
@ConditionalOnProperty(name = {"zubekobo.customers.enabled", "zubekobo.app.enabled"}, havingValue = "true")
class NativeApi {
    static final String BASE = "/api/v1/app";
    private static final String SESSIONS = BASE + "/sessions";
    private static final String REFRESH = SESSIONS + "/refresh";
    private static final String LOGOUT = SESSIONS + "/logout";
    private static final String ME = BASE + "/me";
    private static final String LIMITS = BASE + "/limits";
    private static final String DEVICES = BASE + "/devices";
    private static final String STATEMENT = BASE + "/statement";
    private static final String SAVINGS = BASE + "/savings";
    private static final String INSIGHTS = BASE + "/insights";
    // M8.4: money with the PIN. Each confirm carries an Idempotency-Key and {"pin"} and nothing else.
    private static final String RECIPIENTS = BASE + "/beneficiaries";
    private static final String INTENTS = BASE + "/transfer-intents";
    private static final String BILLERS = BASE + "/billers";
    private static final String BILL_INTENTS = BASE + "/bill-intents";
    private static final String BILLS = BASE + "/bills";
    // M8.5: everything else the website does, served by the web's own handlers (see CustomerApi.APP_TOKEN).
    private static final String REGISTRATIONS = BASE + "/registrations";
    private static final String VERIFICATION = BASE + "/verification";
    private static final String APPLICATIONS = BASE + "/verification-applications";
    private static final String PAYMENTS = BASE + "/payments";
    private static final String LOAN_QUOTES = BASE + "/loan-quotes";
    private static final String LOANS = BASE + "/loans";
    private static final String HOLDS = BASE + "/holds";
    private static final String SECURITY = BASE + "/security";
    private static final String PERIOD = STATEMENT + "/period";
    private static final String INBOX = BASE + "/inbox";

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9_-]{43}");
    private static final Pattern BEARER = Pattern.compile("Bearer ([A-Za-z0-9_-]{43})");
    /** Letters, digits, spaces and a little punctuation, as a phone names itself ("Tolu's Galaxy"). */
    private static final Pattern DEVICE_NAME = Pattern.compile("[\\p{L}\\p{N} .,'’()_-]{1,40}");

    record Issued(String accessToken, Instant accessExpiresAt, String refreshToken, Instant refreshExpiresAt,
                  UUID deviceId) {
        @Override public String toString() { return "App session [redacted]"; }
    }

    record Self(String displayName, String username, CustomerApi.Wallet wallet) {}

    record Device(UUID id, String label, Instant createdAt, Instant lastSeenAt, boolean current) {}

    private final CustomerDatabase db;
    private final CustomerApi customer;

    NativeApi(CustomerDatabase db, CustomerApi customer) {
        this.db = db;
        this.customer = customer;
    }

    @Bean
    @Order(7)
    static SecurityFilterChain appRoutes(HttpSecurity http) {
        return http.securityMatcher(BASE + "/**")
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .logout(l -> l.disable())
                // Bearer tokens only and cookies are refused below, so there is no ambient credential to forge.
                .csrf(c -> c.disable())
                .authorizeHttpRequests(r -> r
                        .requestMatchers(HttpMethod.POST, SESSIONS, REFRESH, LOGOUT, DEVICES + "/*/revoke", INTENTS,
                                INTENTS + "/*/confirm", BILL_INTENTS, BILL_INTENTS + "/*/confirm").permitAll()
                        .requestMatchers(HttpMethod.GET, ME, LIMITS, DEVICES, STATEMENT, SAVINGS, INSIGHTS, RECIPIENTS,
                                BILLERS, BILLS + "/*").permitAll()
                        .requestMatchers(HttpMethod.POST, REGISTRATIONS, APPLICATIONS, VERIFICATION + "/notices/*/read",
                                SAVINGS, SAVINGS + "/*/deposits", SAVINGS + "/*/withdrawals", SAVINGS + "/*/close", LOAN_QUOTES,
                                LOAN_QUOTES + "/*/accept", LOANS + "/*/repayments", HOLDS + "/*/cancel", RECIPIENTS,
                                RECIPIENTS + "/*/remove", INBOX + "/*/read", INBOX + "/read-all", SECURITY + "/reauth",
                                SECURITY + "/pin", SECURITY + "/pin/change", SECURITY + "/recovery", SECURITY + "/freeze",
                                SECURITY + "/unfreeze", SECURITY + "/sign-out-everywhere", SECURITY + "/sessions/*/revoke").permitAll()
                        .requestMatchers(HttpMethod.GET, VERIFICATION, VERIFICATION + "/history", PAYMENTS, PAYMENTS + "/*",
                                BILLS, SAVINGS + "/*/history", LOANS, HOLDS, SECURITY, PERIOD, INBOX).permitAll()
                        .anyRequest().denyAll())
                .build();
    }

    // ---- request checks ------------------------------------------------------------------------

    @ModelAttribute
    void checkRequest(HttpServletRequest request, HttpServletResponse response) {
        response.setHeader("X-Trace-Id", UUID.randomUUID().toString());
        response.setHeader("Cache-Control", "no-store");
        // Browser credentials and proofs have no place here (T24).
        if (request.getHeader(HttpHeaders.COOKIE) != null || request.getHeader("Origin") != null
                || request.getHeader("X-CSRF-Token") != null) {
            throw new CustomerApi.Forbidden();
        }
        if (!customer.expectedHost(request).equals(request.getHeader(HttpHeaders.HOST))) throw new CustomerApi.Forbidden();
        // Only the statement and insights take query parameters, checked by the same code as the web.
        String path = request.getRequestURI();
        if (request.getQueryString() != null && !("GET".equals(request.getMethod())
                && (STATEMENT.equals(path) || INSIGHTS.equals(path) || PAYMENTS.equals(path) || PERIOD.equals(path)))) {
            throw new CustomerApi.Malformed();
        }
    }

    private static String bearer(HttpServletRequest request) {
        var values = Collections.list(request.getHeaders(HttpHeaders.AUTHORIZATION));
        if (values.size() != 1) throw new CustomerApi.Unauthenticated();
        var match = BEARER.matcher(values.getFirst());
        if (!match.matches()) throw new CustomerApi.Unauthenticated();
        return match.group(1);
    }

    /** A bearer token that is a live customer session, or 401. */
    private String session(HttpServletRequest request) {
        String token = bearer(request);
        UUID actor = db.sql.queryForObject("SELECT identity.session_actor(?)", UUID.class, SessionStore.digest(token));
        if (actor == null) throw new CustomerApi.Unauthenticated();
        return token;
    }

    private static String newToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static InetAddress peer(HttpServletRequest request) {
        try {
            return InetAddress.getByName(request.getRemoteAddr());
        } catch (java.io.IOException e) {
            throw new CustomerApi.Forbidden();
        }
    }

    // ---- sign-in and refresh -------------------------------------------------------------------

    @PostMapping(SESSIONS)
    ResponseEntity<Issued> signIn(HttpServletRequest request) {
        var data = CustomerApi.body(request, Set.of("username", "password", "deviceName"));
        String deviceName = CustomerApi.text(data, "deviceName").strip();
        if (!DEVICE_NAME.matcher(deviceName).matches()) throw new IllegalArgumentException("device name");
        var verified = customer.credentials().verify(peer(request), CustomerApi.text(data, "username"),
                CustomerApi.text(data, "password"));
        if (verified.customerId() == null) {
            if (verified.retryAfterSeconds() > 0) throw new CustomerApi.Limited(verified.retryAfterSeconds());
            throw new CustomerApi.LoginFailed();
        }
        String access = newToken();
        String refresh = newToken();
        var rows = db.sql.query("SELECT * FROM identity.issue_device(?,?,?,?,?)", (row, n) -> new Issued(access,
                        row.getTimestamp("access_until").toInstant(), refresh, row.getTimestamp("refresh_until").toInstant(),
                        row.getObject("device_id", UUID.class)),
                verified.customerId(), verified.version(), deviceName, SessionStore.digest(access), SessionStore.digest(refresh));
        // The account changed between the password check and issuance (disabled or new credentials).
        if (rows.isEmpty()) throw new CustomerApi.LoginFailed();
        customer.labelAs(access, "ZubeKobo app · " + deviceName);
        return ResponseEntity.status(HttpStatus.CREATED).body(rows.getFirst());
    }

    @PostMapping(REFRESH)
    Issued refresh(HttpServletRequest request) {
        var data = CustomerApi.body(request, Set.of("refreshToken"));
        String presented = CustomerApi.text(data, "refreshToken");
        if (!TOKEN.matcher(presented).matches()) throw new CustomerApi.Unauthenticated();
        String access = newToken();
        String refresh = newToken();
        record Outcome(String outcome, Issued issued) {}
        var result = db.sql.queryForObject("SELECT * FROM identity.refresh_device(?,?,?)", (row, n) -> {
            String outcome = row.getString("outcome");
            if (!"ISSUED".equals(outcome)) return new Outcome(outcome, null);
            return new Outcome(outcome, new Issued(access, row.getTimestamp("access_until").toInstant(), refresh,
                    row.getTimestamp("refresh_until").toInstant(), row.getObject("device_id", UUID.class)));
        }, SessionStore.digest(presented), SessionStore.digest(access), SessionStore.digest(refresh));
        // Unknown, ended and reused tokens all answer the same: sign in again.
        if (result == null || result.issued() == null) throw new CustomerApi.Unauthenticated();
        String label = db.sql.query("SELECT label FROM identity.devices(?) WHERE current",
                rows -> rows.next() ? rows.getString(1) : null, SessionStore.digest(access));
        customer.labelAs(access, "ZubeKobo app · " + (label == null ? "phone" : label));
        return result.issued();
    }

    /** Signs this phone out: its sessions and refresh token end. Always 204, like the web's sign-out. */
    @PostMapping(LOGOUT)
    ResponseEntity<Void> signOut(HttpServletRequest request) {
        CustomerApi.noBody(request);
        db.sql.queryForObject("SELECT identity.end_device_session(?)", Boolean.class, SessionStore.digest(bearer(request)));
        return ResponseEntity.noContent().build();
    }

    // ---- reads (the same Java logic as the web routes) -------------------------------------------

    @GetMapping(ME)
    Self me(HttpServletRequest request) {
        CustomerApi.noBody(request);
        var me = customer.selfFor(bearer(request));
        if (me == null) throw new CustomerApi.Unauthenticated();
        return new Self(me.displayName(), me.username(), me.wallet());
    }

    @GetMapping(LIMITS)
    RegisteredTransfers.Limits limits(HttpServletRequest request) {
        CustomerApi.noBody(request);
        return customer.limitsFor(session(request));
    }

    @GetMapping(STATEMENT)
    CustomerRecords.Page statement(HttpServletRequest request) {
        CustomerApi.noBody(request);
        return customer.statementFor(session(request), request);
    }

    @GetMapping(SAVINGS)
    SavingsLoans.Goals savings(HttpServletRequest request) {
        CustomerApi.noBody(request);
        return customer.goalsFor(session(request));
    }

    @GetMapping(INSIGHTS)
    Map<String, Object> insights(HttpServletRequest request) {
        CustomerApi.noBody(request);
        return customer.insightsFor(session(request), request);
    }

    @GetMapping(RECIPIENTS)
    Map<String, Object> recipients(HttpServletRequest request) {
        CustomerApi.noBody(request);
        return customer.recipientsFor(session(request));
    }

    // ---- money with the PIN (M8.4): the same Java code as the web's send and bill pages ------------

    /**
     * The phone approves with its six-digit PIN only: passkeys are bound to the website's origin and wait
     * for a hosted domain. Exactly {"pin": "..."}; the PIN is checked by TransactionSecurity, never logged.
     */
    private static Map<String, Object> pin(HttpServletRequest request) {
        return TransactionSecurity.proof(CustomerApi.body(request, Set.of("pin")));
    }

    @PostMapping(INTENTS)
    ResponseEntity<RegisteredTransfers.Review> reviewTransfer(HttpServletRequest request) {
        return customer.reviewTransferFor(session(request), request);
    }

    @PostMapping(INTENTS + "/{id}/confirm")
    ResponseEntity<RegisteredTransfers.Receipt> confirmTransfer(@PathVariable String id, HttpServletRequest request,
                                                                HttpServletResponse response) {
        String token = session(request);
        var proof = pin(request);
        return customer.confirmTransferFor(token, id, null, proof, request, response);
    }

    @GetMapping(BILLERS)
    BillService.Catalogue billers(HttpServletRequest request) {
        CustomerApi.noBody(request);
        session(request);
        return customer.billersFor();
    }

    @PostMapping(BILL_INTENTS)
    ResponseEntity<BillService.Review> reviewBill(HttpServletRequest request) {
        return customer.reviewBillFor(session(request), request);
    }

    @PostMapping(BILL_INTENTS + "/{id}/confirm")
    ResponseEntity<BillService.Receipt> confirmBill(@PathVariable String id, HttpServletRequest request,
                                                    HttpServletResponse response) {
        String token = session(request);
        var proof = pin(request);
        return customer.confirmBillFor(token, id, null, proof, request, response);
    }

    @GetMapping(BILLS + "/{id}")
    BillService.Receipt bill(@PathVariable String id, HttpServletRequest request) {
        CustomerApi.noBody(request);
        return customer.billFor(session(request), id);
    }

    // ---- M8.5: the rest of the website, through the web's own handlers --------------------------------

    /** Checks the bearer token is a live session, then lets the web handler use it as the customer. */
    private HttpServletRequest as(HttpServletRequest request) {
        request.setAttribute(CustomerApi.APP_TOKEN, session(request));
        return request;
    }

    @PostMapping(REGISTRATIONS)
    ResponseEntity<Map<String, Object>> register(HttpServletRequest request) {
        // No session yet: refuse a stray bearer token rather than ignore it.
        if (request.getHeader(HttpHeaders.AUTHORIZATION) != null) throw new CustomerApi.Forbidden();
        return customer.registerFromApp(request);
    }

    @GetMapping(VERIFICATION)
    VerifyService.Status verification(HttpServletRequest request) { return customer.verification(as(request)); }

    @GetMapping(VERIFICATION + "/history")
    VerifyService.History verificationHistory(HttpServletRequest request) { return customer.verificationHistory(as(request)); }

    @PostMapping(APPLICATIONS)
    VerifyService.Result apply(HttpServletRequest request) { return customer.apply(as(request)); }

    @PostMapping(VERIFICATION + "/notices/{id}/read")
    ResponseEntity<Void> readNotice(@PathVariable String id, HttpServletRequest request) { return customer.readNotice(id, as(request)); }

    @GetMapping(PAYMENTS)
    RegisteredTransfers.Page payments(HttpServletRequest request) { return customer.payments(as(request)); }

    @GetMapping(PAYMENTS + "/{id}")
    RegisteredTransfers.Receipt payment(@PathVariable String id, HttpServletRequest request) { return customer.payment(id, as(request)); }

    @GetMapping(BILLS)
    BillService.Page bills(HttpServletRequest request) { return customer.billList(as(request)); }

    @PostMapping(SAVINGS)
    ResponseEntity<Map<String, Object>> createGoal(HttpServletRequest request) { return customer.createGoal(as(request)); }

    @PostMapping(SAVINGS + "/{id}/{direction}")
    ResponseEntity<Map<String, Object>> moveSavings(@PathVariable String id, @PathVariable String direction, HttpServletRequest request) {
        return customer.moveSavings(id, direction, as(request));
    }

    @GetMapping(SAVINGS + "/{id}/history")
    SavingsLoans.History goalHistory(@PathVariable String id, HttpServletRequest request) { return customer.goalHistory(id, as(request)); }

    @PostMapping(LOAN_QUOTES)
    ResponseEntity<SavingsLoans.Quote> loanQuote(HttpServletRequest request) { return customer.loanQuote(as(request)); }

    @PostMapping(LOAN_QUOTES + "/{id}/accept")
    ResponseEntity<Map<String, Object>> acceptLoan(@PathVariable String id, HttpServletRequest request) { return customer.acceptLoan(id, as(request)); }

    @GetMapping(LOANS)
    SavingsLoans.Loans loans(HttpServletRequest request) { return customer.loans(as(request)); }

    @PostMapping(LOANS + "/{id}/repayments")
    ResponseEntity<Map<String, Object>> repay(@PathVariable String id, HttpServletRequest request) { return customer.repay(id, as(request)); }

    @GetMapping(HOLDS)
    Map<String, Object> holds(HttpServletRequest request) { return customer.holds(as(request)); }

    @PostMapping(HOLDS + "/{id}/cancel")
    Map<String, Object> cancelHold(@PathVariable String id, HttpServletRequest request, HttpServletResponse response) {
        return customer.cancelHold(id, as(request), response);
    }

    @GetMapping(PERIOD)
    CustomerRecords.Period period(HttpServletRequest request) { return customer.period(as(request)); }

    @PostMapping(RECIPIENTS)
    ResponseEntity<Map<String, Object>> saveRecipient(HttpServletRequest request) { return customer.saveRecipient(as(request)); }

    @PostMapping(RECIPIENTS + "/{id}/remove")
    ResponseEntity<Void> removeRecipient(@PathVariable String id, HttpServletRequest request) { return customer.removeRecipient(id, as(request)); }

    @GetMapping(INBOX)
    CustomerRecords.Inbox inbox(HttpServletRequest request) { return customer.inbox(as(request)); }

    @PostMapping(INBOX + "/{id}/read")
    ResponseEntity<Void> readMessage(@PathVariable String id, HttpServletRequest request) { return customer.readMessage(id, as(request)); }

    @PostMapping(INBOX + "/read-all")
    Map<String, Object> readAll(HttpServletRequest request) { return customer.readAll(as(request)); }

    /** The Security Centre without passkeys, which stay on the website. */
    @GetMapping(SECURITY)
    Map<String, Object> security(HttpServletRequest request) {
        var body = new java.util.LinkedHashMap<>(customer.securityCentre(as(request)));
        body.put("passkeysAvailable", false);
        return body;
    }

    @PostMapping(SECURITY + "/reauth")
    Map<String, Object> reauth(HttpServletRequest request) { return customer.reauthenticate(as(request)); }

    @PostMapping(SECURITY + "/pin")
    ResponseEntity<Map<String, Object>> createPin(HttpServletRequest request) { return customer.createPin(as(request)); }

    @PostMapping(SECURITY + "/pin/change")
    Map<String, Object> changePin(HttpServletRequest request) { return customer.changePin(as(request)); }

    @PostMapping(SECURITY + "/recovery")
    Map<String, Object> recovery(HttpServletRequest request) { return customer.requestRecovery(as(request)); }

    @PostMapping(SECURITY + "/freeze")
    Map<String, Object> freeze(HttpServletRequest request) { return customer.freeze(as(request)); }

    @PostMapping(SECURITY + "/unfreeze")
    Map<String, Object> unfreeze(HttpServletRequest request) { return customer.unfreeze(as(request)); }

    @PostMapping(SECURITY + "/sign-out-everywhere")
    ResponseEntity<Void> signOutEverywhere(HttpServletRequest request) {
        customer.signOutEverywhere(as(request));
        return ResponseEntity.noContent().build();  // no browser cookie to clear
    }

    @PostMapping(SECURITY + "/sessions/{id}/revoke")
    ResponseEntity<Void> revokeSession(@PathVariable String id, HttpServletRequest request) { return customer.revokeSession(id, as(request)); }

    // ---- devices -------------------------------------------------------------------------------

    @GetMapping(DEVICES)
    Map<String, List<Device>> devices(HttpServletRequest request) {
        CustomerApi.noBody(request);
        String token = session(request);
        var items = db.sql.query("SELECT * FROM identity.devices(?)", (row, n) -> new Device(row.getObject("id", UUID.class),
                row.getString("label"), row.getTimestamp("created_at").toInstant(), row.getTimestamp("last_seen_at").toInstant(),
                row.getBoolean("current")), SessionStore.digest(token));
        return Map.of("items", items);
    }

    @PostMapping(DEVICES + "/{id}/revoke")
    Map<String, Boolean> revoke(@PathVariable String id, HttpServletRequest request) {
        CustomerApi.noBody(request);
        String token = session(request);
        Boolean done = db.sql.queryForObject("SELECT identity.revoke_device(?,?)", Boolean.class, SessionStore.digest(token),
                CustomerApi.uuid(id));
        if (!Boolean.TRUE.equals(done)) throw new CustomerApi.NotFound();
        return Map.of("revoked", true);
    }

    // ---- errors: the same codes and wording as the customer routes --------------------------------

    @ExceptionHandler(TransactionSecurity.Refused.class)
    ResponseEntity<Map<String, Object>> refused(TransactionSecurity.Refused refused, HttpServletResponse response) {
        return customer.refused(refused, response);
    }

    @ExceptionHandler({CustomerApi.Unauthenticated.class, CustomerApi.NotFound.class, CustomerApi.Forbidden.class,
            CustomerApi.Malformed.class, CustomerApi.TooLarge.class, CustomerApi.Limited.class, CustomerApi.LoginFailed.class,
            RegisteredTransfers.IntentExpired.class, SavingsLoans.Ineligible.class, PasswordScreen.Rejected.class,
            CustomerPreAuth.Forbidden.class, IllegalArgumentException.class, IllegalStateException.class, PasswordWork.Busy.class,
            org.springframework.dao.DataAccessException.class, org.springframework.transaction.TransactionException.class})
    ResponseEntity<Map<String, Object>> error(RuntimeException error, HttpServletResponse response) {
        return customer.error(error, response);
    }
}
