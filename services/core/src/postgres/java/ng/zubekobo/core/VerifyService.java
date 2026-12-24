package ng.zubekobo.core;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * ZubeKobo Verify. The customer submits through the customer role. Decisions are recorded through the
 * separate decider role: at once for Tiers 1 and 2, and by the simulated reviewer for Tier 3.
 * Every outcome is simulated from synthetic fixtures. No real identity check, image or document exists.
 */
final class VerifyService {
    record Fixture(String code, String label, String kind) {}
    record Notice(UUID id, String outcome, String tier, String reason, Instant at) {}
    record Status(String tier, String nextTier, List<Fixture> fixtures, String openApplication, String lastOutcome,
                  String lastReason, List<Notice> notices) {}
    record Result(String tier, String outcome, String reason) {}
    record HistoryItem(String kind, String fromTier, String toTier, String fixture, String extraFixture,
                       String reason, String actor, Instant at) {}
    record History(List<HistoryItem> items) {}

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private final CustomerDatabase db;

    VerifyService(CustomerDatabase db) {
        this.db = db;
    }

    /** Deterministic simulated outcomes. Approval has no reason. A rejection always has one. */
    static Result decide(String target, String fixture, String extra) {
        return switch (target) {
            case "TIER_1" -> switch (fixture) {
                case "DEMO-ID-01", "DEMO-TYPEDID-01" -> approved();
                case "DEMO-ID-02" -> rejected("NAME_MISMATCH");
                case "DEMO-ID-03", "DEMO-TYPEDID-02" -> rejected("DOCUMENT_EXPIRED");
                default -> throw new IllegalArgumentException("Unknown fixture");
            };
            // The on-device camera step is only a simulated step and confers no trust of its own.
            case "TIER_2" -> switch (fixture) {
                case "DEMO-SELFIE-00", "DEMO-SELFIE-01", "DEMO-TYPEDSELFIE-01", "DEMO-TYPEDSELFIE-02" -> approved();
                case "DEMO-SELFIE-02", "DEMO-TYPEDSELFIE-03" -> rejected("POOR_QUALITY");
                case "DEMO-TYPEDSELFIE-04" -> rejected("DOCUMENT_EXPIRED");
                default -> throw new IllegalArgumentException("Unknown fixture");
            };
            case "TIER_3" -> {
                // Typed entry: the preview bill always shows the typed address, so only its code can fail it.
                if (extra != null && extra.startsWith("DEMO-TYPEDBILL-")) {
                    if (!"DEMO-TYPEDADDR-01".equals(fixture)) yield rejected("ADDRESS_MISMATCH");
                    yield "DEMO-TYPEDBILL-03".equals(extra) ? rejected("STALE_DOCUMENT") : approved();
                }
                if ("DEMO-BILL-02".equals(extra)) yield rejected("STALE_DOCUMENT");
                String billAddress = "DEMO-BILL-03".equals(extra) ? "DEMO-ADDR-02" : "DEMO-ADDR-01";
                yield billAddress.equals(fixture) ? approved() : rejected("ADDRESS_MISMATCH");
            }
            default -> throw new IllegalArgumentException("Unknown tier");
        };
    }

    private static Result approved() { return new Result(null, "APPROVED", null); }

    private static Result rejected(String reason) { return new Result(null, "REJECTED", reason); }

    Status status(String token) {
        var rows = db.sql.query("SELECT * FROM verify.status(?)", (row, n) -> {
            var fixtures = new ArrayList<Fixture>();
            JSON.readTree(row.getString("r_fixtures")).forEach(f -> fixtures.add(
                    new Fixture(f.get("code").asString(), f.get("label").asString(), f.get("kind").asString())));
            var notices = new ArrayList<Notice>();
            JSON.readTree(row.getString("r_notices")).forEach(x -> notices.add(new Notice(
                    UUID.fromString(x.get("id").asString()), x.get("outcome").asString(), x.get("tier").asString(),
                    text(x, "reason"), Instant.parse(normalize(x.get("at").asString())))));
            // Typed-entry codes are produced only by the format check below, so they are not offered as samples.
            fixtures.removeIf(f -> typed(f.code()));
            return new Status(row.getString("r_tier"), row.getString("r_next"), List.copyOf(fixtures),
                    row.getString("r_open"), row.getString("r_last_outcome"), row.getString("r_last_reason"),
                    List.copyOf(notices));
        }, SessionStore.digest(token));
        if (rows.isEmpty()) throw new CustomerApi.Unauthenticated();
        return rows.getFirst();
    }

    private static String text(JsonNode node, String field) {
        var value = node.get(field);
        return value == null || value.isNull() ? null : value.asString();
    }

    // PostgreSQL renders jsonb timestamps as 2026-12-23T15:20:08.123456+01:00.
    private static String normalize(String timestamp) {
        return java.time.OffsetDateTime.parse(timestamp).toInstant().toString();
    }

    private record Submitted(UUID customer, Result result) {}

    Result apply(String token, UUID key, String target, String fixture, String extra) {
        // A sample request names sample codes only. Typed-entry codes come from applyTyped's format check.
        if (typed(fixture) || typed(extra)) throw new IllegalArgumentException("Typed entry codes are not samples");
        return submit(token, key, target, fixture, extra);
    }

    static boolean typed(String code) {
        return code != null && code.startsWith("DEMO-TYPED");
    }

    // ---- typed fictional entry (story v2) ----------------------------------------------------------------
    // Practice formats only. The values are checked here, mapped to one allowlisted code and then dropped:
    // they are never stored, logged, echoed in an error or passed on. A refusal names the field, never its value.
    private static final java.util.regex.Pattern ALIAS = java.util.regex.Pattern.compile("Demo-[A-Za-z]{2,18}");
    private static final java.util.regex.Pattern NIN = java.util.regex.Pattern.compile("ZK-NIN-[0-9]{4}");
    private static final java.util.regex.Pattern DOCUMENT = java.util.regex.Pattern.compile("ZK-ID-[0-9]{4}");
    private static final java.util.regex.Pattern BILL = java.util.regex.Pattern.compile("ZK-BILL-[0-9]{4}");
    private static final java.util.regex.Pattern UNIT = java.util.regex.Pattern.compile("[1-9][0-9]{0,2}");
    private static final java.util.regex.Pattern STREET = java.util.regex.Pattern.compile("[A-Za-z]{3,18}");
    // Eleven digits look like a real NIN; nine to twelve bare digits like a real ID or phone number.
    private static final java.util.regex.Pattern REAL_LOOKING = java.util.regex.Pattern.compile("[0-9 ]{9,}");
    static final java.util.Map<String, java.util.Set<String>> TYPED_FIELDS = java.util.Map.of(
            "TIER_1", java.util.Set.of("alias", "practiceCode"),
            "TIER_2", java.util.Set.of("documentType", "documentCode", "selfie"),
            "TIER_3", java.util.Set.of("unit", "street", "proofType", "billCode"));

    /** Thrown for a value outside its practice format. Carries only the field name. */
    static TransactionSecurity.Refused format(String field, String value) {
        String code = value != null && REAL_LOOKING.matcher(value).matches() ? "REAL_ID_REFUSED" : "PRACTICE_FORMAT";
        return new TransactionSecurity.Refused(422, code, java.util.Map.of("field", field));
    }

    private static String checked(java.util.Map<String, String> facts, String field, java.util.regex.Pattern pattern) {
        String value = facts.get(field);
        if (value == null || !pattern.matcher(value).matches()) throw format(field, value);
        return value;
    }

    private static String choice(java.util.Map<String, String> facts, String field, java.util.Set<String> allowed) {
        String value = facts.get(field);
        if (value == null || !allowed.contains(value)) throw format(field, null);
        return value;
    }

    /** The allowlisted codes for one typed entry: {fixture, extra or null}. Pure, so it is unit-tested. */
    static String[] typedCodes(String target, java.util.Map<String, String> facts) {
        var expected = TYPED_FIELDS.get(target);
        if (expected == null) throw new IllegalArgumentException("Unknown tier");
        if (!facts.keySet().equals(expected)) throw new CustomerApi.Malformed();
        return switch (target) {
            case "TIER_1" -> {
                checked(facts, "alias", ALIAS);
                String code = checked(facts, "practiceCode", NIN);
                yield new String[] {code.endsWith("0000") ? "DEMO-TYPEDID-02" : "DEMO-TYPEDID-01", null};
            }
            case "TIER_2" -> {
                choice(facts, "documentType", java.util.Set.of("PRACTICE_PASSPORT", "PRACTICE_LICENCE"));
                String code = checked(facts, "documentCode", DOCUMENT);
                String selfie = choice(facts, "selfie", java.util.Set.of("CAMERA", "PORTRAIT_A", "PORTRAIT_B"));
                if (code.endsWith("0000")) yield new String[] {"DEMO-TYPEDSELFIE-04", null};
                yield new String[] {switch (selfie) {
                    case "CAMERA" -> "DEMO-TYPEDSELFIE-01";
                    case "PORTRAIT_A" -> "DEMO-TYPEDSELFIE-02";
                    default -> "DEMO-TYPEDSELFIE-03";
                }, null};
            }
            default -> {
                checked(facts, "unit", UNIT);
                checked(facts, "street", STREET);
                String proof = choice(facts, "proofType", java.util.Set.of("ELECTRICITY", "WATER"));
                String code = checked(facts, "billCode", BILL);
                yield new String[] {"DEMO-TYPEDADDR-01", code.endsWith("0000") ? "DEMO-TYPEDBILL-03"
                        : "ELECTRICITY".equals(proof) ? "DEMO-TYPEDBILL-01" : "DEMO-TYPEDBILL-02"};
            }
        };
    }

    Result applyTyped(String token, UUID key, String target, java.util.Map<String, String> facts) {
        String[] codes = typedCodes(target, facts);
        return submit(token, key, target, codes[0], codes[1]);
    }

    private Result submit(String token, UUID key, String target, String fixture, String extra) {
        // Commit the submission first. A lost decision is completed by replaying the same key.
        var submitted = db.sql.queryForObject("SELECT * FROM verify.submit2(?,?,?,?,?)", (row, n) -> new Submitted(
                row.getObject("r_customer", UUID.class),
                new Result(row.getString("r_tier"), row.getString("r_outcome"), row.getString("r_reason"))),
                SessionStore.digest(token), key, target, fixture, extra);
        if (!"SUBMITTED".equals(submitted.result().outcome())) return submitted.result();
        return record(submitted.customer(), key, decide(target, fixture, extra));
    }

    private Result record(UUID customer, UUID key, Result outcome) {
        return db.decider.queryForObject("SELECT * FROM verify.record_decision(?,?,?,?)",
                (row, n) -> new Result(row.getString("r_tier"), row.getString("r_outcome"), row.getString("r_reason")),
                customer, key, "APPROVED".equals(outcome.outcome()), outcome.reason());
    }

    /** The simulated reviewer: decide Tier 3 applications that have waited at least minAge. */
    int reviewPending(Duration minAge) {
        record Pending(UUID customer, UUID key, String fixture, String extra) {}
        var pending = db.decider.query("SELECT * FROM verify.pending_reviews(?::interval, 20)",
                (row, n) -> new Pending(row.getObject("r_customer", UUID.class), row.getObject("r_key", UUID.class),
                        row.getString("r_fixture"), row.getString("r_extra")),
                minAge.toSeconds() + " seconds");
        for (var p : pending) record(p.customer(), p.key(), decide("TIER_3", p.fixture(), p.extra()));
        return pending.size();
    }

    History history(String token) {
        return new History(db.sql.query("SELECT * FROM verify.history(?)", (row, n) -> new HistoryItem(
                row.getString("r_kind"), row.getString("r_from"), row.getString("r_to"), row.getString("r_fixture"),
                row.getString("r_extra"), row.getString("r_reason"), row.getString("r_actor"),
                row.getTimestamp("r_at").toInstant()), SessionStore.digest(token)));
    }

    void readNotice(String token, UUID notice) {
        Boolean found = db.sql.queryForObject("SELECT verify.read_notice(?,?)", Boolean.class,
                SessionStore.digest(token), notice);
        if (!Boolean.TRUE.equals(found)) throw new CustomerApi.NotFound();
    }
}
