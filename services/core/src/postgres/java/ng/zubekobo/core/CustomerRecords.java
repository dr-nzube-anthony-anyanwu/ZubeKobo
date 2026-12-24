package ng.zubekobo.core;

import java.nio.charset.StandardCharsets;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Phase G reads and small writes for a signed-in customer: the unified statement, period statements,
 * saved recipients and the notifications inbox. Every call goes through PostgreSQL functions that
 * resolve the customer from the session digest, so nothing here can reach another customer's data.
 */
final class CustomerRecords {
    record Line(UUID id, String kind, String status, long amountKobo, long deltaKobo, String title, String detail,
                String reference, Instant at) {}
    record Page(List<Line> items, String nextCursor) {}
    record Period(LocalDate from, LocalDate to, String timeZone, String displayName, String walletReference,
                  long openingKobo, long closingKobo, boolean truncated, List<Line> lines, Instant generatedAt) {}
    record Recipient(UUID id, String nickname, String name, String reference, String accountNumber) {}
    record Saved(UUID id, boolean replay) {}
    record Message(UUID id, String source, String kind, Long amountKobo, String detail, Instant at, boolean read) {}
    record Inbox(int unread, List<Message> items, List<Message> reminders) {}

    static final ZoneId LAGOS = ZoneId.of("Africa/Lagos");
    private static final Pattern CURSOR = Pattern.compile("[0-9]{1,19}\\.[0-9a-f-]{36}");
    private static final Pattern NAIRA = Pattern.compile("₦?\\s*([0-9]{1,3}(,[0-9]{3})+|[0-9]{1,12})(\\.[0-9]{1,2})?");
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private final CustomerDatabase db;

    CustomerRecords(CustomerDatabase db) {
        this.db = db;
    }

    // ---- statement ---------------------------------------------------------------------------------

    private static Line line(ResultSet row) throws SQLException {
        return new Line(row.getObject("r_id", UUID.class), row.getString("r_kind"), row.getString("r_status"),
                row.getLong("r_amount"), row.getLong("r_delta"), row.getString("r_title"), row.getString("r_detail"),
                row.getString("r_reference"), row.getTimestamp("r_at").toInstant());
    }

    /** A naira amount such as 5,000 or ₦5000.50, in kobo, or null when the text is not an amount. */
    static Long naira(String text) {
        String t = text.strip();
        var match = NAIRA.matcher(t);
        if (!match.matches()) return null;
        String whole = match.group(1).replace(",", "");
        String fraction = match.group(3) == null ? "" : match.group(3).substring(1);
        return Long.parseLong(whole) * 100 + (fraction.isEmpty() ? 0 : Long.parseLong((fraction + "0").substring(0, 2)));
    }

    static Timestamp startOf(LocalDate day) {
        return day == null ? null : Timestamp.from(day.atStartOfDay(LAGOS).toInstant());
    }

    Page statement(String token, String cursor, String group, LocalDate from, LocalDate to, String query, int limit) {
        Timestamp beforeAt = null;
        UUID beforeId = null;
        if (cursor != null) {
            String position;
            try {
                position = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.US_ASCII);
            } catch (IllegalArgumentException e) {
                throw new CustomerApi.Malformed();
            }
            if (!CURSOR.matcher(position).matches()) throw new CustomerApi.Malformed();
            String[] parts = position.split("\\.", 2);
            beforeAt = Timestamp.from(Instant.EPOCH.plus(Long.parseLong(parts[0]), ChronoUnit.MICROS));
            beforeId = CustomerApi.uuid(parts[1]);
        }
        if (from != null && to != null && from.isAfter(to)) throw new CustomerApi.Malformed();
        String text = null;
        Long amount = null;
        if (query != null && !query.isBlank()) {
            if (query.length() > 40) throw new CustomerApi.Malformed();
            amount = naira(query);
            if (amount == null) text = query.strip();
        }
        var items = db.sql.query("SELECT * FROM payments.statement(?,?,?,?,?,?,?,?,?)", (row, n) -> line(row),
                SessionStore.digest(token), beforeAt, beforeId, group, startOf(from),
                to == null ? null : startOf(to.plusDays(1)), text, amount, limit + 1);
        String next = null;
        if (items.size() > limit) {
            items = items.subList(0, limit);
            var last = items.getLast();
            long micros = ChronoUnit.MICROS.between(Instant.EPOCH, last.at());
            next = Base64.getUrlEncoder().withoutPadding()
                    .encodeToString((micros + "." + last.id()).getBytes(StandardCharsets.US_ASCII));
        }
        return new Page(List.copyOf(items), next);
    }

    /** Calendar days in Lagos, both inclusive, at most a year. */
    Period period(String token, LocalDate from, LocalDate to) {
        if (from.isAfter(to) || from.plusYears(1).isBefore(to)) throw new CustomerApi.Malformed();
        var me = db.sql.queryForMap("SELECT display_name, wallet_reference FROM portal.customer_self(?)",
                SessionStore.digest(token));
        return db.sql.queryForObject("SELECT * FROM payments.statement_period(?,?,?)", (row, n) -> {
            var lines = new ArrayList<Line>();
            for (JsonNode l : JSON.readTree(row.getString("r_lines"))) {
                lines.add(new Line(UUID.fromString(l.get("id").asString()), l.get("kind").asString(),
                        l.get("status").asString(), l.get("amountKobo").asLong(), l.get("deltaKobo").asLong(),
                        l.get("title").asString(), text(l, "detail"), text(l, "reference"),
                        OffsetDateTime.parse(l.get("at").asString()).toInstant()));
            }
            return new Period(from, to, "Africa/Lagos", (String) me.get("display_name"), (String) me.get("wallet_reference"),
                    row.getLong("r_opening"), row.getLong("r_closing"), row.getBoolean("r_truncated"),
                    List.copyOf(lines), Instant.now());
        }, SessionStore.digest(token), startOf(from), startOf(to.plusDays(1)));
    }

    private static String text(JsonNode node, String field) {
        var value = node.get(field);
        return value == null || value.isNull() ? null : value.asString();
    }

    // ---- saved recipients --------------------------------------------------------------------------

    List<Recipient> recipients(String token) {
        return db.sql.query("SELECT * FROM payments.recipients(?)", (row, n) -> new Recipient(
                row.getObject("r_id", UUID.class), row.getString("r_nickname"), row.getString("r_name"),
                row.getString("r_reference"), row.getString("r_number")), SessionStore.digest(token));
    }

    /** The caller's own account number, or null if the wallet has none (never after finance V5). */
    String ownNumber(String token) {
        return db.sql.queryForObject("SELECT payments.own_account_number(?)", String.class, SessionStore.digest(token));
    }

    /** Phase H: save by account number. Null when no such account exists. */
    Saved saveByNumber(String token, UUID key, String number, String nickname) {
        String name = nickname.strip();
        if (name.isEmpty() || name.length() > 30 || name.chars().anyMatch(Character::isISOControl)) {
            throw new IllegalArgumentException("Invalid nickname");
        }
        var rows = db.sql.query("SELECT * FROM payments.add_beneficiary_by_number(?,?,?,?)", (row, n) -> new Saved(
                row.getObject("r_id", UUID.class), row.getBoolean("r_replay")), SessionStore.digest(token), key, number, name);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    Saved save(String token, UUID key, String reference, String nickname) {
        String name = nickname.strip();
        if (name.isEmpty() || name.length() > 30 || name.chars().anyMatch(Character::isISOControl)) {
            throw new IllegalArgumentException("Invalid nickname");
        }
        if (reference.length() > 40) throw new IllegalArgumentException("Invalid reference");
        return db.sql.queryForObject("SELECT * FROM payments.add_beneficiary(?,?,?,?)", (row, n) -> new Saved(
                row.getObject("r_id", UUID.class), row.getBoolean("r_replay")),
                SessionStore.digest(token), key, reference, name);
    }

    void remove(String token, UUID id) {
        if (!Boolean.TRUE.equals(db.sql.queryForObject("SELECT payments.remove_beneficiary(?,?)", Boolean.class,
                SessionStore.digest(token), id))) throw new CustomerApi.NotFound();
    }

    // ---- inbox -------------------------------------------------------------------------------------

    Inbox inbox(String token) {
        byte[] digest = SessionStore.digest(token);
        var items = new ArrayList<Message>();
        var reminders = new ArrayList<Message>();
        db.sql.query("SELECT * FROM payments.inbox(?)", row -> {
            UUID id = row.getObject("r_id", UUID.class);
            var message = new Message(id, id == null ? "REMINDER" : "PAYMENTS", row.getString("r_kind"),
                    row.getLong("r_amount"), row.getString("r_detail"), row.getTimestamp("r_at").toInstant(),
                    row.getBoolean("r_read"));
            (id == null ? reminders : items).add(message);
        }, digest);
        db.sql.query("SELECT * FROM verify.notices(?)", row -> {
            String tier = row.getString("r_tier");
            String reason = row.getString("r_reason");
            items.add(new Message(row.getObject("r_id", UUID.class), "VERIFY", row.getString("r_outcome"), null,
                    tier + (reason == null ? "" : " · " + reason), row.getTimestamp("r_at").toInstant(),
                    row.getBoolean("r_read")));
        }, digest);
        // Phase I: mandatory security alerts (new PIN, lock, freeze, recovery, passkeys, sessions).
        db.sql.query("SELECT * FROM security.events(?, 50) WHERE r_alert", row -> {
            items.add(new Message(row.getObject("r_id", UUID.class), "SECURITY", row.getString("r_kind"), null,
                    row.getString("r_detail"), row.getTimestamp("r_at").toInstant(), row.getBoolean("r_seen")));
        }, digest);
        items.sort(Comparator.comparing(Message::at).reversed());
        reminders.sort(Comparator.comparing(Message::at));
        int unread = (int) items.stream().filter(m -> !m.read()).count();
        return new Inbox(unread, List.copyOf(items.subList(0, Math.min(items.size(), 50))), List.copyOf(reminders));
    }

    void read(String token, UUID id) {
        byte[] digest = SessionStore.digest(token);
        Integer changed = db.sql.queryForObject("SELECT payments.read_notifications(?,?)", Integer.class, digest, id);
        if (changed != null && changed > 0) return;
        boolean own = Boolean.TRUE.equals(db.sql.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM payments.inbox(?) WHERE r_id = ?)", Boolean.class, digest, id));
        if (own) return;  // already read
        if (Boolean.TRUE.equals(db.sql.queryForObject("SELECT verify.read_notice(?,?)", Boolean.class, digest, id))) return;
        Integer seen = db.sql.queryForObject("SELECT security.seen(?,?)", Integer.class, digest, id);
        boolean alert = Boolean.TRUE.equals(db.sql.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM security.events(?, 100) WHERE r_id = ? AND r_alert)", Boolean.class, digest, id));
        if ((seen == null || seen == 0) && !alert) throw new CustomerApi.NotFound();
    }

    int readAll(String token) {
        byte[] digest = SessionStore.digest(token);
        Integer changed = db.sql.queryForObject("SELECT payments.read_notifications(?, NULL)", Integer.class, digest);
        int total = changed == null ? 0 : changed;
        for (var notice : db.sql.queryForList("SELECT r_id FROM verify.notices(?) WHERE NOT r_read", UUID.class, digest)) {
            db.sql.queryForObject("SELECT verify.read_notice(?,?)", Boolean.class, digest, notice);
            total++;
        }
        Integer alerts = db.sql.queryForObject("SELECT security.seen(?, NULL)", Integer.class, digest);
        return total + (alerts == null ? 0 : alerts);
    }
}
