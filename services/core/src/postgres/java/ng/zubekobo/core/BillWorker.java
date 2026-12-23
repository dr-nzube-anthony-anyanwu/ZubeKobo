package ng.zubekobo.core;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Background polling for unresolved bills. Survives logout and restart because all state is in PostgreSQL. */
@Component
@EnableScheduling
@ConditionalOnProperty(name = "zubekobo.bills.enabled", havingValue = "true")
class BillWorker {
    private static final Logger LOG = LoggerFactory.getLogger(BillWorker.class);
    private final BillProcessor processor;

    BillWorker(BillProcessor processor) {
        this.processor = processor;
    }

    @Scheduled(fixedDelayString = "${zubekobo.bills.poll-ms:2000}")
    void poll() {
        try {
            for (var due : processor.due(10)) {
                switch (due.action()) {
                    case "SETTLE" -> processor.settle(due.bill());
                    case "RELEASE" -> processor.release(due.bill());
                    default -> processor.attempt(due.bill());
                }
            }
        } catch (RuntimeException failure) {
            // Holds stay in place. The next poll tries again. Never infer a result from an error.
            LOG.warn("Bill worker pass skipped: {}", failure.getClass().getSimpleName());
        }
    }
}
