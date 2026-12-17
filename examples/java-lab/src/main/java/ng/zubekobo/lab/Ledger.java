package ng.zubekobo.lab;

import java.util.*;

/** One instance per practice session. Synchronization protects this JVM only. */
public final class Ledger {
    public record Receipt(UUID id, long debit, long credit, boolean posted) {}
    public record Result(Receipt receipt, boolean replay) {}
    public record Snapshot(long ada, long emeka, List<Receipt> entries) {}

    private final Map<UUID, Receipt> commands = new LinkedHashMap<>();

    public synchronized Result transfer(UUID key, Money amount) {
        Objects.requireNonNull(key);
        long kobo = amount.kobo();
        Receipt old = commands.get(key);
        if (old != null) {
            if (old.credit() != kobo) throw new IllegalArgumentException("KEY_CONFLICT");
            return new Result(old, true);
        }
        if (commands.size() >= 100) throw new IllegalArgumentException("RESET_REQUIRED");
        // One immutable record represents the entire decision. Declines never enter the journal.
        boolean accepted = snapshot().ada() >= kobo;
        Receipt receipt = new Receipt(UUID.randomUUID(), Math.negateExact(kobo), kobo, accepted);
        commands.put(key, receipt);
        return new Result(receipt, false);
    }

    public synchronized Snapshot snapshot() {
        long ada = 10_000_000L, emeka = 3_000_000L;
        var journal = commands.values().stream().filter(Receipt::posted).toList();
        for (Receipt entry : journal) {
            ada = Math.addExact(ada, entry.debit());
            emeka = Math.addExact(emeka, entry.credit());
        }
        if (ada < 0 || Math.addExact(ada, emeka) != 13_000_000L)
            throw new IllegalStateException("Ledger invariant failed");
        return new Snapshot(ada, emeka, journal);
    }
}
