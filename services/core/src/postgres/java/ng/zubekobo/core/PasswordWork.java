package ng.zubekobo.core;

import java.util.concurrent.Semaphore;
import java.util.function.Supplier;

/** One budget per JVM for customer Argon2id operations. Never queue a password here. */
final class PasswordWork {
    private static final Semaphore SLOTS = new Semaphore(2);

    static final class Busy extends RuntimeException {
        Busy() { super("Password service busy"); }
    }

    private PasswordWork() {}

    static <T> T run(Supplier<T> operation) {
        if (!SLOTS.tryAcquire()) throw new Busy();
        try {
            return operation.get();
        } finally {
            SLOTS.release();
        }
    }
}
