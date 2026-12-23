-- Only the presented login can be revoked. Repeated calls leave its first timestamp intact.
CREATE FUNCTION identity.revoke_session(digest bytea) RETURNS void
LANGUAGE sql STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    UPDATE identity.login_session SET revoked_at=greatest(issued_at,clock_timestamp())
    WHERE token_hash=digest AND revoked_at IS NULL;
$$;

CREATE FUNCTION identity.renew_session(digest bytea) RETURNS timestamptz
LANGUAGE plpgsql STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    actor uuid;
    version_at_lock uuid;
    observed timestamptz;
    deadline timestamptz;
BEGIN
    -- Serialize with status and credential changes before locking the individual session.
    SELECT c.id,c.auth_version INTO actor,version_at_lock
    FROM identity.customer c JOIN identity.login_session s ON s.customer_id=c.id
    WHERE s.token_hash=digest AND c.login_enabled AND s.auth_version=c.auth_version
    FOR SHARE OF c;
    IF NOT FOUND THEN RETURN NULL; END IF;

    PERFORM 1 FROM identity.login_session
    WHERE token_hash=digest AND customer_id=actor AND auth_version=version_at_lock
      AND revoked_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RETURN NULL; END IF;

    -- Time spent waiting on either lock counts toward expiry.
    observed := clock_timestamp();
    UPDATE identity.login_session
    SET idle_until=least(absolute_until,greatest(idle_until,observed + interval '30 minutes'))
    WHERE token_hash=digest AND issued_at<=observed AND idle_until>observed AND absolute_until>observed
    RETURNING idle_until INTO deadline;
    RETURN deadline;
END;
$$;

REVOKE ALL ON FUNCTION identity.revoke_session(bytea), identity.renew_session(bytea) FROM PUBLIC;
