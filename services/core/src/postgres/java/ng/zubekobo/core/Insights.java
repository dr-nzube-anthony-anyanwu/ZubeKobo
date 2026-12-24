package ng.zubekobo.core;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * M4 / P6: where the customer's money went in a month, from their own posted statement lines only, with a
 * short summary. The summary is checked AI text (cached for the day) or a template with the same numbers.
 * No names, references or account numbers are sent to the intelligence service: only totals by category.
 */
final class Insights {
    // Statement kinds (payments.statement_lines) grouped into what a customer recognises.
    private static final Map<String, String[]> OUT = new LinkedHashMap<>(Map.of(
            "TRANSFER_OUT", new String[]{"transfers", "Transfers sent"},
            "BILL", new String[]{"bills", "Bills"},
            "SAVINGS_DEPOSIT", new String[]{"savings", "Moved to savings"},
            "LOAN_REPAYMENT", new String[]{"loans", "Loan repayments"}));
    private static final Map<String, String[]> IN = new LinkedHashMap<>(Map.of(
            "TRANSFER_IN", new String[]{"received", "Money received"},
            "OPENING", new String[]{"opening", "Opening credit"},
            "SAVINGS_WITHDRAWAL", new String[]{"from-savings", "From savings"},
            "LOAN_DISBURSEMENT", new String[]{"loan-in", "Loans received"}));

    record Totals(long in, long out, Map<String, Long> outBy, Map<String, Long> inBy, Map<LocalDate, long[]> days) {}

    private final CustomerRecords records;
    private final Optional<IntelligenceClient> intelligence;

    Insights(CustomerRecords records, Optional<IntelligenceClient> intelligence) {
        this.records = records;
        this.intelligence = intelligence;
    }

    private Totals totals(String token, YearMonth month) {
        LocalDate from = month.atDay(1);
        LocalDate today = LocalDate.now(CustomerRecords.LAGOS);
        LocalDate to = month.atEndOfMonth().isAfter(today) ? (from.isAfter(today) ? from : today) : month.atEndOfMonth();
        var period = records.period(token, from, to);
        long in = 0, out = 0;
        var outBy = new LinkedHashMap<String, Long>();
        var inBy = new LinkedHashMap<String, Long>();
        var days = new java.util.TreeMap<LocalDate, long[]>();
        for (var d = from; !d.isAfter(to); d = d.plusDays(1)) days.put(d, new long[2]);
        for (var line : period.lines()) {
            if (!"POSTED".equals(line.status()) || line.deltaKobo() == 0) continue;
            var day = line.at().atZone(CustomerRecords.LAGOS).toLocalDate();
            long[] slot = days.computeIfAbsent(day, k -> new long[2]);
            if (line.deltaKobo() < 0) {
                long v = -line.deltaKobo();
                out += v;
                slot[1] += v;
                var key = OUT.getOrDefault(line.kind(), new String[]{"other-out", "Other"})[0];
                outBy.merge(key, v, Long::sum);
            } else {
                in += line.deltaKobo();
                slot[0] += line.deltaKobo();
                var key = IN.getOrDefault(line.kind(), new String[]{"other-in", "Other"})[0];
                inBy.merge(key, line.deltaKobo(), Long::sum);
            }
        }
        return new Totals(in, out, outBy, inBy, days);
    }

    Map<String, Object> month(JdbcTemplate sql, String token, YearMonth month) {
        var now = totals(token, month);
        var before = totals(token, month.minusMonths(1));
        var body = new LinkedHashMap<String, Object>();
        body.put("month", month.toString());
        body.put("moneyInKobo", now.in());
        body.put("moneyOutKobo", now.out());
        body.put("previousOutKobo", before.out());
        body.put("out", categories(now.outBy(), OUT, "other-out"));
        body.put("in", categories(now.inBy(), IN, "other-in"));
        var days = new ArrayList<Map<String, Object>>();
        now.days().forEach((d, v) -> days.add(Map.of("date", d.toString(), "inKobo", v[0], "outKobo", v[1])));
        body.put("days", days);

        var evidence = evidence(now, before);
        String fingerprint = fingerprint(month, evidence);
        byte[] digest = SessionStore.digest(token);
        var cached = sql.query("SELECT * FROM security.insight_get(?,?,?)",
                (r, n) -> Map.of("text", r.getString("r_text"), "source", r.getString("r_source")),
                digest, month.atDay(1), fingerprint);
        Map<String, Object> summary;
        if (!cached.isEmpty()) {
            summary = new LinkedHashMap<>(cached.getFirst());
        } else {
            String text = template(now, before);
            summary = new LinkedHashMap<>(Map.of("text", text, "source", "TEMPLATE"));
            if (intelligence.isEmpty() || now.in() + now.out() == 0) {
                sql.queryForObject("SELECT security.insight_put(?,?,?,?,?)::text", String.class, digest, month.atDay(1),
                        fingerprint, text, "TEMPLATE");
            } else {
                // The AI summary is written in the background; this request answers at once with the template.
                summary.put("updating", true);
                UUID customer = sql.queryForObject("SELECT identity.session_actor(?)", UUID.class, digest);
                // Only checked AI text is cached; after a failure the next view tries again (within the daily caps).
                AiBackground.submit("insight:" + customer + ":" + fingerprint, () -> intelligence
                        .flatMap(c -> c.explain("insight", RiskEngine.subject("insight", customer), evidence))
                        .ifPresent(ai -> sql.queryForObject("SELECT security.insight_put(?,?,?,?,?)::text", String.class,
                                digest, month.atDay(1), fingerprint, ai.text(), "MODEL")));
            }
        }
        body.put("summary", summary);
        return body;
    }

    private static List<Map<String, Object>> categories(Map<String, Long> by, Map<String, String[]> names, String otherKey) {
        var out = new ArrayList<Map<String, Object>>();
        for (var e : names.values()) {
            Long v = by.get(e[0]);
            if (v != null && v > 0) out.add(Map.of("key", e[0], "label", e[1], "kobo", v));
        }
        Long other = by.get(otherKey);
        if (other != null && other > 0) out.add(Map.of("key", "other", "label", "Other", "kobo", other));
        out.sort((a, b) -> Long.compare((Long) b.get("kobo"), (Long) a.get("kobo")));
        return out;
    }

    private static List<IntelligenceClient.Fact> evidence(Totals now, Totals before) {
        var facts = new ArrayList<IntelligenceClient.Fact>();
        facts.add(new IntelligenceClient.Fact("in", "Money in this month", RiskEngine.naira(now.in())));
        facts.add(new IntelligenceClient.Fact("out", "Money out this month", RiskEngine.naira(now.out())));
        facts.add(new IntelligenceClient.Fact("out-prev", "Money out last month", RiskEngine.naira(before.out())));
        for (var e : OUT.values()) {
            Long v = now.outBy().get(e[0]);
            if (v != null && v > 0) facts.add(new IntelligenceClient.Fact(e[0], e[1], RiskEngine.naira(v)));
        }
        now.outBy().entrySet().stream().max(Map.Entry.comparingByValue()).ifPresent(top -> facts.add(
                new IntelligenceClient.Fact("top", "Largest category", OUT.values().stream()
                        .filter(n -> n[0].equals(top.getKey())).map(n -> n[1]).findFirst().orElse("Other"))));
        return facts;
    }

    static String template(Totals now, Totals before) {
        if (now.in() + now.out() == 0) return "No money has moved in your wallet this month yet.";
        var s = new StringBuilder("This month " + RiskEngine.naira(now.in()) + " came in and "
                + RiskEngine.naira(now.out()) + " went out");
        var top = now.outBy().entrySet().stream().max(Map.Entry.comparingByValue());
        if (top.isPresent()) {
            String label = OUT.values().stream().filter(n -> n[0].equals(top.get().getKey())).map(n -> n[1])
                    .findFirst().orElse("Other");
            s.append(", most of it in ").append(label.toLowerCase(java.util.Locale.ROOT)).append(" (")
                    .append(RiskEngine.naira(top.get().getValue())).append(')');
        }
        s.append('.');
        if (before.out() > 0) {
            s.append(now.out() > before.out() ? " That is more than the " : now.out() < before.out()
                    ? " That is less than the " : " That matches the ").append(RiskEngine.naira(before.out()))
                    .append(" that went out last month.");
        }
        return s.toString();
    }

    private static String fingerprint(YearMonth month, List<IntelligenceClient.Fact> facts) {
        try {
            var md = MessageDigest.getInstance("SHA-256");
            md.update(month.toString().getBytes(StandardCharsets.UTF_8));
            for (var f : facts) md.update((f.id() + "=" + f.value() + ";").getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(md.digest());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
