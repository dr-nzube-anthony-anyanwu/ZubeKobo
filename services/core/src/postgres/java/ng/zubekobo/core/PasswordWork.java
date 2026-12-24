package ng.zubekobo.core;

import java.time.Duration;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/**
 * One budget per JVM for customer Argon2id operations (19 MiB each): at most two at a time.
 * Passwords never queue: a third sign-in is refused at once. A transaction-PIN approval (M6) may wait a
 * few seconds for a slot instead, and holds that one slot for the whole approval, so a busy server is
 * answered before the attempt is recorded and never counts as a wrong PIN (see hold()).
 */
final class PasswordWork {
    private static final Semaphore SLOTS = new Semaphore(2);
    private static final ThreadLocal<Integer> HELD = ThreadLocal.withInitial(() -> 0);

    static final class Busy extends RuntimeException {
        Busy() { super("Password service busy"); }
    }

    private PasswordWork() {}

    /** One bounded operation, refused at once when both slots are taken (unless this thread holds one). */
    static <T> T run(Supplier<T> operation) {
        if (HELD.get() > 0) return operation.get();  // inside hold(): the slot is already taken
        if (!SLOTS.tryAcquire()) throw new Busy();
        try {
            return operation.get();
        } finally {
            SLOTS.release();
        }
    }

    /**
     * Waits up to {@code wait} for one slot and holds it for the whole {@code operation}; bounded operations
     * inside it reuse that slot instead of taking another. Used for a PIN approval: busy is answered
     * before the attempt is recorded.
     */
    static <T> T hold(Duration wait, Supplier<T> operation) {
        boolean acquired;
        try {
            acquired = SLOTS.tryAcquire(wait.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Busy();
        }
        if (!acquired) throw new Busy();
        HELD.set(HELD.get() + 1);
        try {
            return operation.get();
        } finally {
            HELD.set(HELD.get() - 1);
            SLOTS.release();
        }
    }
}
