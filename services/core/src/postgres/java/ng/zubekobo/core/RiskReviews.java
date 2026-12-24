package ng.zubekobo.core;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * M4: held transfers as the customer and the reviewer see them, with their explanations. An explanation is
 * written once per case and audience: checked AI text when the intelligence service answers within its
 * budget, otherwise a template built from the same facts. Both say only what the facts say.
 */
final class RiskReviews {
    private static final JsonMapper JSON = JsonMapper.builder().build();

    record Explained(String text, String source) {}

    /** The explanation as the API shows it; {@code updating} while the AI wording is being written. */
    private static Map<String, Object> shown(String text, String source, boolean updating) {
        var m = new LinkedHashMap<String, Object>();
        m.put("text", text);
        m.put("source", source);
        if (updating) m.put("updating", true);
        return m;
    }

    private final Optional<IntelligenceClient> intelligence;

    RiskReviews(Optional<IntelligenceClient> intelligence) {
        this.intelligence = intelligence;
    }

    static RiskEngine.Facts facts(String json) {
        JsonNode n = JSON.readTree(json);
        return new RiskEngine.Facts(n.path("amountKobo").asLong(), n.path("medianKobo").asLong(),
                n.path("priorCount").asInt(), n.path("newRecipient").asBoolean(), n.path("newDevice").asBoolean(),
                n.path("lagosHour").asInt(), n.path("paymentsLastHour").asInt(), n.path("recentFailures").asBoolean(),
                n.path("recentRecovery").asBoolean(), n.path("accountAgeDays").asInt());
    }

    /** Checked AI wording, or empty when the AI is off, over budget, slow or its answer failed the checks. */
    Optional<String> aiText(String task, UUID caseId, RiskEngine.Facts f, Double score, Double threshold, List<String> rules) {
        return intelligence.flatMap(c -> c.explain(task, RiskEngine.subject("case", caseId),
                RiskEngine.evidence(f, "review_staff".equals(task), score, threshold, rules))).map(IntelligenceClient.Explanation::text);
    }

    Explained explain(String task, UUID caseId, RiskEngine.Facts f, Double score, Double threshold, List<String> rules) {
        boolean staff = "review_staff".equals(task);
        var answer = intelligence.flatMap(c -> c.explain(task, RiskEngine.subject("case", caseId),
                RiskEngine.evidence(f, staff, score, threshold, rules)));
        if (answer.isPresent()) return new Explained(answer.get().text(), "MODEL");
        return new Explained(staff ? RiskEngine.staffTemplate(f, score, threshold, rules)
                : RiskEngine.customerTemplate(f, rules), "TEMPLATE");
    }

    /** The caller's held and decided transfers, newest first, writing missing explanations for open ones. */
    List<Map<String, Object>> customerHolds(JdbcTemplate sql, RegisteredTransfers transfers, String token) {
        byte[] digest = SessionStore.digest(token);
        record Case(UUID id, String status, List<String> rules, RiskEngine.Facts facts, String text, String source) {}
        var cases = new LinkedHashMap<UUID, Case>();
        sql.query("SELECT * FROM security.my_reviews(?)", (org.springframework.jdbc.core.RowCallbackHandler) r -> {
            var rules = List.of((String[]) r.getArray("r_rules").getArray());
            cases.put(r.getObject("r_payment", UUID.class), new Case(r.getObject("r_id", UUID.class), r.getString("r_status"),
                    rules, facts(r.getString("r_facts")), r.getString("r_text"), r.getString("r_source")));
        }, digest);
        var out = new ArrayList<Map<String, Object>>();
        int written = 0;
        for (var hold : transfers.holds(token)) {
            var c = cases.get(hold.payment());
            if (c == null) continue;
            String text = c.text(), source = c.source();
            boolean updating = false;
            if (text == null && "OPEN".equals(c.status())) {
                text = RiskEngine.customerTemplate(c.facts(), c.rules());
                source = "TEMPLATE";
                if (intelligence.isEmpty()) {
                    sql.queryForObject("SELECT security.set_customer_text(?,?,?,?)::text", String.class, digest, c.id(), text, source);
                } else if (written < 3) {  // the AI wording is written in the background; this request never waits
                    updating = true;
                    written++;
                    // Only checked AI text is saved; after a failure the next view tries again (five calls a case a day).
                    AiBackground.submit("customer:" + c.id(), () -> aiText("review_customer", c.id(), c.facts(), null, null, c.rules())
                            .ifPresent(t -> sql.queryForObject("SELECT security.set_customer_text(?,?,?,?)::text", String.class,
                                    digest, c.id(), t, "MODEL")));
                }
            }
            var m = new LinkedHashMap<String, Object>();
            m.put("paymentId", hold.payment());
            m.put("amountKobo", hold.amountKobo());
            m.put("state", "HELD".equals(hold.state()) ? "HELD" : "POSTED".equals(hold.state()) ? "SENT" : hold.outcome());
            m.put("counterparty", hold.counterparty());
            m.put("accountNumber", hold.number());
            m.put("heldAt", hold.heldAt());
            m.put("decidedAt", hold.decidedAt());
            m.put("reference", hold.reference());
            m.put("reasons", c.rules().stream().map(RiskEngine::ruleWords).toList());
            m.put("explanation", text == null ? null : shown(text, source, updating));
            out.add(m);
        }
        return out;
    }

    /**
     * Open cases for a reviewer, writing missing staff summaries (at most three per request). The rows are
     * read first and the connection released before any explanation is written: an AI call can take seconds
     * and must never hold one of the small staff pool's connections.
     */
    List<Map<String, Object>> queue(JdbcTemplate staffSql, byte[] staffDigest) {
        record Row(UUID id, String customer, long amount, Double score, Double threshold, String model, List<String> rules,
                   RiskEngine.Facts facts, String text, String source, Instant heldAt) {}
        var rows = staffSql.query("SELECT * FROM security.review_queue(?)", (r, n) -> new Row(
                r.getObject("r_id", UUID.class), r.getString("r_customer"), r.getLong("r_amount"),
                r.getObject("r_score") == null ? null : r.getDouble("r_score"),
                r.getObject("r_threshold") == null ? null : r.getDouble("r_threshold"), r.getString("r_model"),
                List.of((String[]) r.getArray("r_rules").getArray()), facts(r.getString("r_facts")),
                r.getString("r_text"), r.getString("r_source"), r.getTimestamp("r_created").toInstant()), staffDigest);
        var out = new ArrayList<Map<String, Object>>();
        int written = 0;
        for (var c : rows) {
            String text = c.text(), source = c.source();
            boolean updating = false;
            if (text == null) {
                text = RiskEngine.staffTemplate(c.facts(), c.score(), c.threshold(), c.rules());
                source = "TEMPLATE";
                if (intelligence.isEmpty()) {
                    staffSql.queryForObject("SELECT security.set_staff_text(?,?,?,?)::text", String.class, staffDigest, c.id(),
                            text, source);
                } else if (written < 3) {
                    updating = true;
                    written++;
                    AiBackground.submit("staff:" + c.id(), () -> aiText("review_staff", c.id(), c.facts(), c.score(), c.threshold(), c.rules())
                            .ifPresent(t -> staffSql.queryForObject("SELECT security.set_staff_text(?,?,?,?)::text", String.class,
                                    staffDigest, c.id(), t, "MODEL")));
                }
            }
            var m = new LinkedHashMap<String, Object>();
            m.put("id", c.id());
            m.put("customer", c.customer());
            m.put("amountKobo", c.amount());
            m.put("score", c.score());
            m.put("threshold", c.threshold());
            m.put("modelVersion", c.model());
            m.put("rules", c.rules().stream().map(RiskEngine::ruleWords).toList());
            m.put("facts", RiskEngine.evidence(c.facts(), false, null, null, c.rules()).stream()
                    .map(x -> Map.of("label", x.label(), "value", x.value())).toList());
            m.put("summary", shown(text, source, updating));
            m.put("heldAt", c.heldAt());
            out.add(m);
        }
        return out;
    }

    static Instant now() { return Instant.now(); }
}
