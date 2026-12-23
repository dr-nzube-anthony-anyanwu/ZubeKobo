-- Separate Flyway history in identity. Run as zk_identity_owner only.
CREATE TABLE identity.customer (
    id uuid PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP CHECK (isfinite(created_at))
);

CREATE TABLE identity.login_session (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES identity.customer(id) ON DELETE RESTRICT,
    token_hash bytea NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    issued_at timestamptz NOT NULL CHECK (isfinite(issued_at)),
    idle_until timestamptz NOT NULL,
    absolute_until timestamptz NOT NULL,
    revoked_at timestamptz,
    CHECK (issued_at < idle_until AND idle_until <= absolute_until
           AND absolute_until <= issued_at + interval '12 hours'),
    CHECK (revoked_at IS NULL OR (isfinite(revoked_at) AND revoked_at >= issued_at))
);

CREATE INDEX login_by_customer ON identity.login_session(customer_id);
CREATE INDEX login_expiry ON identity.login_session(idle_until, id);

-- The idle deadline is always at or before the absolute deadline.
CREATE FUNCTION identity.purge_expired_logins() RETURNS bigint
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    WITH expired AS (
        SELECT id FROM identity.login_session
        WHERE idle_until <= statement_timestamp()
        ORDER BY idle_until, id
        LIMIT 100 FOR UPDATE SKIP LOCKED
    ), removed AS (
        DELETE FROM identity.login_session l USING expired e
        WHERE l.id = e.id RETURNING 1
    )
    SELECT count(*) FROM removed;
$$;
REVOKE ALL ON FUNCTION identity.purge_expired_logins() FROM PUBLIC;
GRANT USAGE ON SCHEMA identity TO zk_login_cleanup;
GRANT EXECUTE ON FUNCTION identity.purge_expired_logins() TO zk_login_cleanup;
