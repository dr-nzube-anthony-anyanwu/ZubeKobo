-- Independent rolling signup budget. No customer, request key or address is stored.
CREATE TABLE throttle.signup_slot (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tag bytea NOT NULL CHECK (octet_length(tag)=32),
    expires_at timestamptz NOT NULL CHECK (isfinite(expires_at))
);
CREATE INDEX signup_budget ON throttle.signup_slot(tag,expires_at);
CREATE INDEX signup_expiry ON throttle.signup_slot(expires_at);

CREATE FUNCTION throttle.reserve_signup(client_tag bytea) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    checked_at timestamptz;
    deadline timestamptz;
BEGIN
    IF octet_length(client_tag) IS DISTINCT FROM 32 THEN
        RAISE EXCEPTION 'Invalid throttle key' USING ERRCODE='22023';
    END IF;
    IF current_setting('transaction_isolation') <> 'read committed' THEN
        RAISE EXCEPTION 'Signup reservation requires read committed';
    END IF;

    WITH expired AS (
        SELECT id FROM throttle.signup_slot WHERE expires_at <= statement_timestamp()
        ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
    )
    DELETE FROM throttle.signup_slot s USING expired e WHERE s.id=e.id;

    -- Take a fresh snapshot after the previous holder commits. Count by the full tag.
    PERFORM pg_advisory_xact_lock(7303,hashtext(encode(client_tag,'hex')));
    checked_at := clock_timestamp();
    SELECT min(expires_at) INTO deadline FROM throttle.signup_slot
        WHERE tag=client_tag AND expires_at>checked_at HAVING count(*)>=5;
    IF deadline IS NOT NULL THEN
        RETURN ceil(extract(epoch FROM deadline-checked_at))::integer;
    END IF;
    INSERT INTO throttle.signup_slot(tag,expires_at) VALUES(client_tag,checked_at+interval '1 hour');
    RETURN 0;
END;
$$;
REVOKE ALL ON FUNCTION throttle.reserve_signup(bytea) FROM PUBLIC;
