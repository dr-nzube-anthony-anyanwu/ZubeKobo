package ng.zubekobo.core;

import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * M4: AI wording is written in the background, so no customer or reviewer request ever waits on a model.
 * A request answers at once with the written template (marked "updating"); this writer asks the
 * intelligence service, then stores the checked AI text, or the template when the AI is unavailable, once.
 * Two threads, a bounded queue (extra work is dropped and retried on the next view) and at most one job
 * per key at a time, so repeated page loads never multiply calls or cost.
 */
final class AiBackground {
    private static final Logger LOG = LoggerFactory.getLogger(AiBackground.class);
    private static final ThreadPoolExecutor POOL = new ThreadPoolExecutor(1, 2, 30, TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(20), r -> {
                Thread t = new Thread(r, "zk-ai-writer");
                t.setDaemon(true);
                return t;
            }, new ThreadPoolExecutor.AbortPolicy());  // a full queue rejects: the key is freed below
    private static final Set<String> IN_FLIGHT = ConcurrentHashMap.newKeySet();

    private AiBackground() {}

    /** Runs {@code job} once for {@code key} unless the same key is already being written. */
    static void submit(String key, Runnable job) {
        if (!IN_FLIGHT.add(key)) return;
        try {
            POOL.execute(() -> {
                try {
                    job.run();
                } catch (RuntimeException e) {
                    LOG.warn("Background AI wording failed ({}); the template stays in place", e.getClass().getSimpleName());
                } finally {
                    IN_FLIGHT.remove(key);
                }
            });
        } catch (java.util.concurrent.RejectedExecutionException e) {
            IN_FLIGHT.remove(key);  // dropped while busy: the next view tries again
        }
    }
}
