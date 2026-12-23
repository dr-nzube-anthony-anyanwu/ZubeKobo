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
                case "DEMO-ID-01" -> approved();
                case "DEMO-ID-02" -> rejected("NAME_MISMATCH");
                case "DEMO-ID-03" -> rejected("DOCUMENT_EXPIRED");
                default -> throw new IllegalArgumentException("Unknown fixture");
            };
            // The on-device camera step is only a simulated step and confers no trust of its own.
            case "TIER_2" -> switch (fixture) {
                case "DEMO-SELFIE-00", "DEMO-SELFIE-01" -> approved();
                case "DEMO-SELFIE-02" -> rejected("POOR_QUALITY");
                default -> throw new IllegalArgumentException("Unknown fixture");
            };
            case "TIER_3" -> {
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
