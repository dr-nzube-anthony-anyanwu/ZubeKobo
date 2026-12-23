-- One durable dispatch intent per hold. After the first attempt, only GET is legal.
CREATE TABLE provider_attempt (
    session_id uuid NOT NULL,
    payment_id uuid NOT NULL,
    attempt_no integer NOT NULL CHECK (attempt_no > 0),
    trace_id uuid NOT NULL UNIQUE,
    method text NOT NULL CHECK (method = CASE WHEN attempt_no=1 THEN 'PUT' ELSE 'GET' END),
    started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    lease_until timestamptz NOT NULL DEFAULT clock_timestamp() + interval '5 seconds',
    PRIMARY KEY (session_id,payment_id,attempt_no),
    FOREIGN KEY (session_id,payment_id) REFERENCES hold(session_id,payment_id) ON DELETE CASCADE
);

CREATE TABLE provider_observation (
    session_id uuid NOT NULL,
    payment_id uuid NOT NULL,
    attempt_no integer NOT NULL,
    outcome text NOT NULL CHECK (outcome IN ('UNKNOWN','PENDING','SUCCESS','FAILED','CONFLICT')),
    observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (session_id,payment_id,attempt_no),
    FOREIGN KEY (session_id,payment_id,attempt_no)
        REFERENCES provider_attempt(session_id,payment_id,attempt_no) ON DELETE CASCADE
);

-- Retain the original reservation evidence. Even a crash before the reply is
-- recorded leaves a durable UNKNOWN and permits only same-reference recovery.
CREATE VIEW provider_progress AS
SELECT p.session_id,p.id,p.provider_ref,p.amount_kobo,
       CASE WHEN a.attempt_no IS NULL THEN p.state ELSE 'UNKNOWN' END AS state,
       a.attempt_no,a.lease_until,o.outcome
FROM payment p
JOIN hold h ON (h.session_id,h.payment_id)=(p.session_id,p.id)
JOIN outbox b ON (b.session_id,b.payment_id)=(p.session_id,p.id)
LEFT JOIN LATERAL (
    SELECT attempt_no,lease_until FROM provider_attempt
    WHERE session_id=p.session_id AND payment_id=p.id ORDER BY attempt_no DESC LIMIT 1
) a ON true
LEFT JOIN provider_observation o ON (o.session_id,o.payment_id,o.attempt_no)=(p.session_id,p.id,a.attempt_no)
WHERE p.provider_ref IS NOT NULL AND p.state='RESERVED' AND h.status='ACTIVE' AND b.event_type='payment.reserved';

-- A separate statement after this lock sees the latest committed attempt.
CREATE FUNCTION lock_provider_payment(s uuid, pid uuid) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
    SELECT p.id FROM public.payment p WHERE p.session_id=s AND p.id=pid
      AND p.provider_ref IS NOT NULL AND p.state='RESERVED' FOR UPDATE;
$$;
REVOKE ALL ON FUNCTION lock_provider_payment(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lock_provider_payment(uuid,uuid) TO zk_runtime;
GRANT SELECT ON provider_progress TO zk_runtime;
GRANT SELECT, INSERT ON provider_attempt,provider_observation TO zk_runtime;
