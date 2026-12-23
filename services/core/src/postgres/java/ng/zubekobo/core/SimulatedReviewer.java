package ng.zubekobo.core;

import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Clearly labelled stand-in for a human Tier 3 review, used only while Command is off. With Command on
 * (phase F), staff holding VERIFY_REVIEW decide instead. Decides deterministically from the sample address
 * and bill after a short wait. Uses the decider role.
 */
@Component
@EnableScheduling
@ConditionalOnExpression("${zubekobo.customers.enabled:false} and !${zubekobo.command.enabled:false}")
class SimulatedReviewer {
    private static final Logger LOG = LoggerFactory.getLogger(SimulatedReviewer.class);
    private final VerifyService verify;
    private final Duration delay;

    SimulatedReviewer(CustomerDatabase db, @Value("${zubekobo.verify.review-delay-seconds:20}") long delaySeconds) {
        this.verify = new VerifyService(db);
        this.delay = Duration.ofSeconds(Math.max(0, delaySeconds));
    }

    @Scheduled(fixedDelayString = "${zubekobo.verify.review-poll-ms:5000}")
    void review() {
        try {
            int decided = verify.reviewPending(delay);
            if (decided > 0) LOG.info("Simulated Tier 3 review decided {} application(s)", decided);
        } catch (RuntimeException failure) {
            // Leave applications in review. The next run retries. Never approve on error.
            LOG.warn("Simulated review skipped: {}", failure.getClass().getSimpleName());
        }
    }
}
