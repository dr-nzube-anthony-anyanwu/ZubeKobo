-- Opt-in staff history only. Existing principals remain pending or revoked.
ALTER TABLE staff.principal
    DROP CONSTRAINT principal_status_check,
    ADD CONSTRAINT principal_status_check CHECK (status IN ('PENDING','ACTIVE','REVOKED')),
    ADD COLUMN grant_version bigint NOT NULL DEFAULT 1 CHECK (grant_version > 0);

-- A status transition invalidates every session, including any issued before activation.
CREATE FUNCTION staff.advance_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF NEW.grant_version < OLD.grant_version THEN
        RAISE EXCEPTION 'Staff version cannot decrease' USING ERRCODE = '23514';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status THEN
        NEW.grant_version := OLD.grant_version + 1;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION staff.advance_version() FROM PUBLIC;
CREATE TRIGGER principal_version BEFORE UPDATE ON staff.principal
    FOR EACH ROW EXECUTE FUNCTION staff.advance_version();

CREATE TABLE staff.login_session (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id uuid NOT NULL REFERENCES staff.principal(id) ON DELETE RESTRICT,
    token_hash bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    grant_version bigint NOT NULL CHECK (grant_version > 0),
    issued_at timestamptz NOT NULL CHECK (isfinite(issued_at)),
    last_seen_at timestamptz NOT NULL CHECK (isfinite(last_seen_at) AND last_seen_at >= issued_at),
    -- A completed challenge requires a freshly issued session.
    mfa_at timestamptz CHECK (mfa_at = issued_at),
    revoked_at timestamptz CHECK (isfinite(revoked_at) AND revoked_at >= issued_at)
);
CREATE INDEX staff_session_actor ON staff.login_session(actor_id);

-- Resolve identity only. Permission and scope decisions are separate.
CREATE FUNCTION staff.current_actor(digest bytea) RETURNS uuid
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT p.id
    FROM staff.login_session s JOIN staff.principal p ON p.id = s.actor_id
    WHERE s.token_hash = digest AND p.status = 'ACTIVE'
      AND s.grant_version = p.grant_version
      AND s.revoked_at IS NULL AND s.mfa_at IS NOT NULL
      AND s.last_seen_at <= statement_timestamp()
      AND statement_timestamp() < s.last_seen_at + interval '10 minutes'
      AND statement_timestamp() < s.issued_at + interval '4 hours';
$$;
REVOKE ALL ON FUNCTION staff.current_actor(bytea) FROM PUBLIC;
GRANT USAGE ON SCHEMA staff TO zk_staff_session_reader;
GRANT EXECUTE ON FUNCTION staff.current_actor(bytea) TO zk_staff_session_reader;
