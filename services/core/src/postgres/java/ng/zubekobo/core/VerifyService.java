package ng.zubekobo.core;

import java.util.List;
import java.util.UUID;
import tools.jackson.databind.json.JsonMapper;

/**
 * ZubeKobo Verify for phase B: tier status and the Tier 1 sample check. The customer submits through
 * the customer role. The simulated verifier decides through the separate decider role.
 */
final class VerifyService {
    record Fixture(String code, String label) {}
    record Status(String tier, String nextTier, List<Fixture> fixtures, String lastOutcome, String lastReason) {}
    record Result(String tier, String outcome, String reason) {}

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private final CustomerDatabase db;

    VerifyService(CustomerDatabase db) {
        this.db = db;
    }

    /** Deterministic simulated outcomes for the synthetic fixtures. No real identity check happens. */
    static Result decide(String fixture) {
        return switch (fixture) {
            case "DEMO-ID-01" -> new Result(null, "APPROVED", null);
            case "DEMO-ID-02" -> new Result(null, "REJECTED", "NAME_MISMATCH");
            case "DEMO-ID-03" -> new Result(null, "REJECTED", "DOCUMENT_EXPIRED");
            default -> throw new IllegalArgumentException("Unknown fixture");
        };
    }

    Status status(String token) {
        var rows = db.sql.query("SELECT * FROM verify.status(?)", (row, n) -> {
            var fixtures = JSON.readTree(row.getString("r_fixtures"));
            var list = new java.util.ArrayList<Fixture>();
            fixtures.forEach(f -> list.add(new Fixture(f.get("code").asString(), f.get("label").asString())));
            return new Status(row.getString("r_tier"), row.getString("r_next"), List.copyOf(list),
                    row.getString("r_last_outcome"), row.getString("r_last_reason"));
        }, SessionStore.digest(token));
        if (rows.isEmpty()) throw new CustomerApi.Unauthenticated();
        return rows.getFirst();
    }

    private record Submitted(UUID customer, Result result) {}

    Result apply(String token, UUID key, String target, String fixture) {
        // Commit the submission first. A lost decision is completed by replaying the same key.
        var submitted = db.sql.queryForObject("SELECT * FROM verify.submit(?,?,?,?)", (row, n) -> new Submitted(
                row.getObject("r_customer", UUID.class),
                new Result(row.getString("r_tier"), row.getString("r_outcome"), row.getString("r_reason"))),
                SessionStore.digest(token), key, target, fixture);
        if (!"SUBMITTED".equals(submitted.result().outcome())) return submitted.result();
        var outcome = decide(fixture);
        return db.decider.queryForObject("SELECT * FROM verify.record_decision(?,?,?,?)",
                (row, n) -> new Result(row.getString("r_tier"), row.getString("r_outcome"), row.getString("r_reason")),
                submitted.customer(), key, "APPROVED".equals(outcome.outcome()), outcome.reason());
    }
}
