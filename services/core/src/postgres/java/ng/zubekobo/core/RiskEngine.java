package ng.zubekobo.core;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * M4 Shield: a risk decision for every transfer, made before the money moves (docs/07-AI.md).
 *
 * <p>Three separate steps. PostgreSQL computes the facts from the customer's earlier activity only
 * ({@code security.risk_facts}). The intelligence service scores them with the model trained on synthetic
 * data ({@link IntelligenceClient}); when it is off or unreachable the rules below still apply. Java then
 * applies this documented policy: a transfer is held for a person to review when a rule fires, or when the
 * model score reaches its frozen threshold and the customer has enough history to compare with. Nothing
 * here can post, reverse or block money by itself: a hold waits for a reviewer or the customer.
 */
final class RiskEngine {
    /** Rules, each written out so a reviewer and the customer can be told exactly what fired. */
    static final String RULE_RATIO = "RATIO_NEW_RECIPIENT_NEW_DEVICE";   // > 10x usual, new recipient, new device
    static final String RULE_TAKEOVER = "TAKEOVER_SIGNALS";             // new device + recipient after a wrong PIN or reset
    static final String RULE_BURST = "BURST_TO_NEW_RECIPIENT";          // 4+ payments in the last hour, then a new recipient
    static final String RULE_FIRST = "LARGE_FIRST_PAYMENT";             // no history, over ₦50,000, new recipient
    static final String RULE_MODEL = "MODEL_SCORE";                     // model score at or above its threshold
    static final int MODEL_MIN_HISTORY = 3;                             // fewer earlier payments: rules only

    record Facts(long amountKobo, long medianKobo, int priorCount, boolean newRecipient, boolean newDevice,
                 int lagosHour, int paymentsLastHour, boolean recentFailures, boolean recentRecovery,
                 int accountAgeDays) {
        Map<String, Object> json() {
            var m = new LinkedHashMap<String, Object>();
            m.put("amountKobo", amountKobo);
            m.put("medianKobo", medianKobo);
            m.put("priorCount", priorCount);
            m.put("newRecipient", newRecipient);
            m.put("newDevice", newDevice);
            m.put("lagosHour", lagosHour);
            m.put("paymentsLastHour", paymentsLastHour);
            m.put("recentFailures", recentFailures);
            m.put("recentRecovery", recentRecovery);
            m.put("accountAgeDays", accountAgeDays);
            return m;
        }
    }

    record Decision(boolean review, Double score, Double threshold, String modelVersion, List<String> rules,
                    List<String> reasons, Facts facts, String targetHash) {
        String decision() { return review ? "REVIEW" : "ALLOW"; }
    }

    private final JdbcTemplate sql;
    private final Optional<IntelligenceClient> intelligence;

    RiskEngine(JdbcTemplate sql, Optional<IntelligenceClient> intelligence) {
        this.sql = sql;
        this.intelligence = intelligence;
    }

    Decision assess(String token, UUID intent) {
        record Row(Facts facts, String targetHash) {}
        var row = sql.queryForObject("SELECT * FROM security.risk_facts(?,?)", (r, n) -> new Row(new Facts(
                r.getLong("r_amount"), r.getLong("r_median"), r.getInt("r_prior"), r.getBoolean("r_new_recipient"),
                r.getBoolean("r_new_device"), r.getInt("r_hour"), r.getInt("r_last_hour"), r.getBoolean("r_failures"),
                r.getBoolean("r_recovery"), r.getInt("r_age_days")), r.getString("r_target_hash")),
                SessionStore.digest(token), intent);
        var score = intelligence.flatMap(c -> c.score(row.facts()));
        return decide(row.facts(), score, row.targetHash());
    }

    static Decision decide(Facts f, Optional<IntelligenceClient.Score> score, String targetHash) {
        var rules = new ArrayList<String>();
        if (f.medianKobo() > 0 && f.amountKobo() > 10 * f.medianKobo() && f.newRecipient() && f.newDevice()) {
            rules.add(RULE_RATIO);
        }
        if (f.newDevice() && f.newRecipient() && (f.recentFailures() || f.recentRecovery()) && f.amountKobo() >= 1_000_000) {
            rules.add(RULE_TAKEOVER);
        }
        if (f.paymentsLastHour() >= 4 && f.newRecipient()) rules.add(RULE_BURST);
        if (f.priorCount() == 0 && f.newRecipient() && f.amountKobo() > 5_000_000) rules.add(RULE_FIRST);
        if (score.isPresent() && f.priorCount() >= MODEL_MIN_HISTORY && score.get().score() >= score.get().threshold()) {
            rules.add(RULE_MODEL);
        }
        return new Decision(!rules.isEmpty(), score.map(IntelligenceClient.Score::score).orElse(null),
                score.map(IntelligenceClient.Score::threshold).orElse(null),
                score.map(IntelligenceClient.Score::modelVersion).orElse(null), List.copyOf(rules),
                score.map(IntelligenceClient.Score::reasons).orElse(List.of()), f, targetHash);
    }

    // ---- plain words --------------------------------------------------------------------------------

    static String naira(long kobo) {
        return String.format(java.util.Locale.ROOT, "₦%,d.%02d", kobo / 100, Math.abs(kobo % 100));
    }

    /** The facts a reader is shown, with ids the AI must cite. Only the customer's own, non-identifying facts. */
    static List<IntelligenceClient.Fact> evidence(Facts f, boolean forStaff, Double score, Double threshold, List<String> rules) {
        var out = new ArrayList<IntelligenceClient.Fact>();
        out.add(new IntelligenceClient.Fact("amount", "Amount", naira(f.amountKobo())));
        if (f.medianKobo() > 0) {
            out.add(new IntelligenceClient.Fact("median", "Usual payment", naira(f.medianKobo())));
            out.add(new IntelligenceClient.Fact("ratio", "Times the usual payment",
                    Long.toString(Math.round((double) f.amountKobo() / f.medianKobo()))));
        } else {
            out.add(new IntelligenceClient.Fact("history", "Earlier payments", "None yet to compare with"));
        }
        out.add(new IntelligenceClient.Fact("recipient", "Recipient", f.newRecipient() ? "New, never paid before" : "Paid before"));
        out.add(new IntelligenceClient.Fact("device", "Device", f.newDevice() ? "New sign-in device" : "A device used before"));
        if (f.lagosHour() <= 5) out.add(new IntelligenceClient.Fact("hour", "Time of day",
                String.format(java.util.Locale.ROOT, "%02d:00 Lagos", f.lagosHour())));
        if (f.paymentsLastHour() >= 2) out.add(new IntelligenceClient.Fact("burst", "Payments in the last hour",
                Integer.toString(f.paymentsLastHour())));
        if (f.recentFailures()) out.add(new IntelligenceClient.Fact("failures", "Wrong PIN", "In the last hour"));
        if (f.recentRecovery()) out.add(new IntelligenceClient.Fact("recovery", "PIN reset", "In the last day"));
        if (forStaff) {
            if (score != null) out.add(new IntelligenceClient.Fact("score", "Model score",
                    String.format(java.util.Locale.ROOT, "%.2f (review at %.2f)", score, threshold)));
            for (int i = 0; i < rules.size(); i++) {  // one fact per rule keeps each value short (the service allows 80)
                out.add(new IntelligenceClient.Fact("rule-" + (i + 1), "Why it was held", ruleWords(rules.get(i))));
            }
        }
        return out;
    }

    static String ruleWords(String rule) {
        return switch (rule) {
            case RULE_RATIO -> "much larger than usual, to a new recipient, from a new device";
            case RULE_TAKEOVER -> "new device and recipient soon after a wrong PIN or reset";
            case RULE_BURST -> "several payments in the last hour, then a new recipient";
            case RULE_FIRST -> "a large first payment to a new recipient";
            case RULE_MODEL -> "unusual compared with this customer's history (model)";
            default -> "unusual activity";
        };
    }

    /** Shown when the AI is off, over budget or its answer failed the checks. */
    static String customerTemplate(Facts f, List<String> rules) {
        var why = new ArrayList<String>();
        if (f.medianKobo() > 0 && f.amountKobo() > 5 * f.medianKobo()) {
            why.add("it is about " + Math.round((double) f.amountKobo() / f.medianKobo()) + " times your usual payment of "
                    + naira(f.medianKobo()));
        } else if (f.priorCount() == 0 && f.amountKobo() > 5_000_000) {
            why.add("it is a large first payment");
        }
        if (f.newRecipient()) why.add("it goes to someone you have not paid before");
        if (f.newDevice()) why.add("it was sent from a new device");
        if (f.recentFailures()) why.add("a wrong PIN was entered in the last hour");
        if (f.recentRecovery()) why.add("your PIN was reset in the last day");
        if (f.paymentsLastHour() >= 4) why.add("several payments were sent in the last hour");
        String reasons = why.isEmpty() ? "it looks different from how you usually pay" : String.join(", ", why);
        return "Your transfer of " + naira(f.amountKobo()) + " is waiting for a quick check because " + reasons
                + ". A person will look at it soon. Nothing has left your account, and you can cancel it while it waits.";
    }

    static String staffTemplate(Facts f, Double score, Double threshold, List<String> rules) {
        var s = new StringBuilder("Held because: ")
                .append(String.join("; ", rules.stream().map(RiskEngine::ruleWords).toList())).append(". ");
        s.append(naira(f.amountKobo()));
        if (f.medianKobo() > 0) {
            s.append(" against a usual ").append(naira(f.medianKobo())).append(" (about ")
                    .append(Math.round((double) f.amountKobo() / f.medianKobo())).append(" times)");
        } else {
            s.append(" with no earlier payments to compare");
        }
        s.append(". Recipient ").append(f.newRecipient() ? "new" : "paid before").append(", device ")
                .append(f.newDevice() ? "new" : "known").append('.');
        if (score != null) s.append(String.format(java.util.Locale.ROOT, " Model score %.2f (review at %.2f).", score, threshold));
        return s.toString();
    }

    static String subject(String kind, UUID id) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest((kind + ":" + id).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(h, 0, 16);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
