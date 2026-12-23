-- Sliding ten-minute windows. Only keyed pseudonyms are stored.
CREATE TABLE throttle.slot (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    scope text NOT NULL CHECK (scope IN ('CLIENT','ACCOUNT')),
    tag bytea NOT NULL CHECK (octet_length(tag)=32),
    expires_at timestamptz NOT NULL CHECK (isfinite(expires_at))
);
CREATE INDEX slot_budget ON throttle.slot(scope,tag,expires_at);
CREATE INDEX slot_expiry ON throttle.slot(expires_at);

CREATE FUNCTION throttle.purge_expired() RETURNS bigint
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    WITH expired AS (
        SELECT id FROM throttle.slot WHERE expires_at <= statement_timestamp()
        ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED
    ), removed AS (
        DELETE FROM throttle.slot s USING expired e WHERE s.id=e.id RETURNING 1
    )
    SELECT count(*) FROM removed;
$$;

CREATE FUNCTION throttle.reserve(client_tag bytea, account_tag bytea)
RETURNS TABLE(ticket uuid, retry_seconds integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    checked_at timestamptz;
    deadline timestamptz;
BEGIN
    IF octet_length(client_tag) IS DISTINCT FROM 32 OR octet_length(account_tag) IS DISTINCT FROM 32 THEN
        RAISE EXCEPTION 'Invalid throttle key' USING ERRCODE='22023';
    END IF;
    PERFORM throttle.purge_expired();
    -- Always lock client first. Hash collisions only serialize unrelated requests.
    PERFORM pg_advisory_xact_lock(7301,hashtext(encode(client_tag,'hex')));
    checked_at := clock_timestamp();
    SELECT min(expires_at) INTO deadline FROM throttle.slot
        WHERE scope='CLIENT' AND tag=client_tag AND expires_at>checked_at HAVING count(*)>=10;
    IF deadline IS NULL THEN
        INSERT INTO throttle.slot(scope,tag,expires_at)
            VALUES('CLIENT',client_tag,checked_at+interval '10 minutes');
        PERFORM pg_advisory_xact_lock(7302,hashtext(encode(account_tag,'hex')));
        checked_at := clock_timestamp();
        SELECT min(expires_at) INTO deadline FROM throttle.slot
            WHERE scope='ACCOUNT' AND tag=account_tag AND expires_at>checked_at HAVING count(*)>=5;
        IF deadline IS NULL THEN
            INSERT INTO throttle.slot(scope,tag,expires_at)
                VALUES('ACCOUNT',account_tag,checked_at+interval '10 minutes') RETURNING id INTO ticket;
        END IF;
    END IF;
    retry_seconds := coalesce(ceil(extract(epoch FROM deadline-checked_at))::integer,0);
    RETURN NEXT;
END;
$$;

-- A successful verification releases only the random account ticket issued to this attempt.
CREATE FUNCTION throttle.succeeded(ticket uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    DELETE FROM throttle.slot WHERE scope='ACCOUNT' AND id=ticket;
$$;

REVOKE ALL ON FUNCTION throttle.reserve(bytea,bytea), throttle.succeeded(uuid), throttle.purge_expired() FROM PUBLIC;
GRANT USAGE ON SCHEMA throttle TO zk_login_limiter;
GRANT EXECUTE ON FUNCTION throttle.reserve(bytea,bytea), throttle.succeeded(uuid), throttle.purge_expired()
    TO zk_login_limiter;
