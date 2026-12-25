-- M8.3: phones as separately managed devices (docs/Mobile.md). Additive only: web logins keep
-- device_id NULL and behave exactly as before.
--
-- A phone signs in once and receives a device, a 15-minute access session (an ordinary login_session
-- row, so every existing check, read and "sign out everywhere" applies) and a 30-day refresh token.
-- Each refresh is used once and replaced; presenting a used one ends the whole device. A refresh token
-- carries the customer's auth_version, so a password change or "sign out everywhere" ends it too.

CREATE TABLE identity.customer_device (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES identity.customer(id) ON DELETE RESTRICT,
    label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 40),
    created_at timestamptz NOT NULL,
    last_seen_at timestamptz NOT NULL,
    revoked_at timestamptz,
    CHECK (last_seen_at >= created_at),
    CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);
CREATE INDEX customer_device_active ON identity.customer_device(customer_id, last_seen_at) WHERE revoked_at IS NULL;

CREATE TABLE identity.device_refresh (
    token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    device_id uuid NOT NULL REFERENCES identity.customer_device(id) ON DELETE RESTRICT,
    auth_version uuid NOT NULL,
    issued_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    used_at timestamptz,
    CHECK (expires_at > issued_at AND expires_at <= issued_at + interval '30 days'),
    CHECK (used_at IS NULL OR used_at >= issued_at)
);
CREATE INDEX device_refresh_by_device ON identity.device_refresh(device_id);

ALTER TABLE identity.login_session ADD COLUMN device_id uuid REFERENCES identity.customer_device(id) ON DELETE RESTRICT;
CREATE INDEX login_by_device ON identity.login_session(device_id) WHERE device_id IS NOT NULL;

-- Ends a device: its sessions first, then the device row (one lock order for every caller).
CREATE FUNCTION identity.end_device(d uuid) RETURNS void
LANGUAGE sql STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    UPDATE identity.login_session SET revoked_at = greatest(issued_at, clock_timestamp())
        WHERE device_id = d AND revoked_at IS NULL;
    UPDATE identity.customer_device SET revoked_at = greatest(created_at, clock_timestamp())
        WHERE id = d AND revoked_at IS NULL;
$$;
REVOKE ALL ON FUNCTION identity.end_device(uuid) FROM PUBLIC;

-- Revoking one phone session anywhere (for example in the Security Centre) ends that phone, so its
-- refresh token cannot quietly start a new session. Refresh never revokes the previous access session;
-- it simply expires within 15 minutes.
CREATE FUNCTION identity.session_revoked() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    PERFORM identity.end_device(NEW.device_id);
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION identity.session_revoked() FROM PUBLIC;
CREATE TRIGGER end_device_with_session AFTER UPDATE OF revoked_at ON identity.login_session
    FOR EACH ROW WHEN (NEW.device_id IS NOT NULL AND OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL)
    EXECUTE FUNCTION identity.session_revoked();

-- Sign-in from a phone, after Java verified the password. Keeps at most five active phones: the one
-- unused longest is signed out.
CREATE FUNCTION identity.issue_device(actor uuid, verified_version uuid, p_label text, access_digest bytea,
                                      refresh_digest bytea)
RETURNS TABLE(device_id uuid, access_until timestamptz, refresh_until timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    issued timestamptz;
    d uuid;
    old uuid;
BEGIN
    -- Serializes with credential changes and with other sign-ins of the same customer.
    PERFORM 1 FROM identity.customer c
      WHERE c.id = actor AND c.login_enabled AND c.auth_version = verified_version
      FOR NO KEY UPDATE;
    IF NOT FOUND THEN RETURN; END IF;
    FOR old IN SELECT x.id FROM identity.customer_device x
               WHERE x.customer_id = actor AND x.revoked_at IS NULL
               ORDER BY x.last_seen_at DESC, x.id OFFSET 4 LOOP
        PERFORM identity.end_device(old);
    END LOOP;
    issued := clock_timestamp();
    INSERT INTO identity.customer_device(customer_id, label, created_at, last_seen_at)
        VALUES (actor, p_label, issued, issued) RETURNING id INTO d;
    INSERT INTO identity.login_session(customer_id, token_hash, auth_version, issued_at, idle_until, absolute_until, device_id)
        VALUES (actor, access_digest, verified_version, issued, issued + interval '15 minutes',
                issued + interval '15 minutes', d);
    INSERT INTO identity.device_refresh(token_hash, device_id, auth_version, issued_at, expires_at)
        VALUES (refresh_digest, d, verified_version, issued, issued + interval '30 days');
    device_id := d;
    access_until := issued + interval '15 minutes';
    refresh_until := issued + interval '30 days';
    RETURN NEXT;
END;
$$;

-- Exchange a refresh token once for a new access session and a new refresh token.
-- outcome: ISSUED, UNKNOWN (no such token), ENDED (expired, revoked or credentials changed) or
-- REUSED (presented twice: the device is ended because someone else may hold a copy).
CREATE FUNCTION identity.refresh_device(old_digest bytea, access_digest bytea, refresh_digest bytea)
RETURNS TABLE(device_id uuid, access_until timestamptz, refresh_until timestamptz, outcome text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    d uuid;
    owner uuid;
    r identity.device_refresh;
    dv identity.customer_device;
    issued timestamptz;
BEGIN
    SELECT x.device_id INTO d FROM identity.device_refresh x WHERE x.token_hash = old_digest;
    IF NOT FOUND THEN outcome := 'UNKNOWN'; RETURN NEXT; RETURN; END IF;
    SELECT x.customer_id INTO owner FROM identity.customer_device x WHERE x.id = d;
    -- Same lock order as sign-in and credential changes: customer, then device, then token.
    PERFORM 1 FROM identity.customer c WHERE c.id = owner FOR SHARE;
    SELECT * INTO dv FROM identity.customer_device x WHERE x.id = d FOR UPDATE;
    SELECT * INTO r FROM identity.device_refresh x WHERE x.token_hash = old_digest FOR UPDATE;
    IF r.used_at IS NOT NULL THEN
        PERFORM identity.end_device(d);
        outcome := 'REUSED'; RETURN NEXT; RETURN;
    END IF;
    issued := clock_timestamp();
    IF dv.revoked_at IS NOT NULL OR r.expires_at <= issued THEN
        outcome := 'ENDED'; RETURN NEXT; RETURN;
    END IF;
    PERFORM 1 FROM identity.customer c WHERE c.id = owner AND c.login_enabled AND c.auth_version = r.auth_version;
    IF NOT FOUND THEN
        PERFORM identity.end_device(d);
        outcome := 'ENDED'; RETURN NEXT; RETURN;
    END IF;
    UPDATE identity.device_refresh SET used_at = issued WHERE token_hash = old_digest;
    INSERT INTO identity.login_session(customer_id, token_hash, auth_version, issued_at, idle_until, absolute_until, device_id)
        VALUES (owner, access_digest, r.auth_version, issued, issued + interval '15 minutes',
                issued + interval '15 minutes', d);
    INSERT INTO identity.device_refresh(token_hash, device_id, auth_version, issued_at, expires_at)
        VALUES (refresh_digest, d, r.auth_version, issued, issued + interval '30 days');
    UPDATE identity.customer_device SET last_seen_at = issued WHERE id = d;
    device_id := d;
    access_until := issued + interval '15 minutes';
    refresh_until := issued + interval '30 days';
    outcome := 'ISSUED';
    RETURN NEXT;
END;
$$;

-- Sign out on the phone: ends the device that holds this access session.
CREATE FUNCTION identity.end_device_session(access_digest bytea) RETURNS boolean
LANGUAGE plpgsql STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    d uuid;
BEGIN
    SELECT s.device_id INTO d FROM identity.login_session s
    WHERE s.token_hash = access_digest AND s.device_id IS NOT NULL;
    IF d IS NULL THEN RETURN false; END IF;
    PERFORM identity.end_device(d);
    RETURN true;
END;
$$;

-- The signed-in customer's active phones, marking the one making this request.
CREATE FUNCTION identity.devices(access_digest bytea)
RETURNS TABLE(id uuid, label text, created_at timestamptz, last_seen_at timestamptz, current boolean)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT d.id, d.label, d.created_at, d.last_seen_at,
           d.id IS NOT DISTINCT FROM (SELECT s.device_id FROM identity.login_session s WHERE s.token_hash = access_digest)
    FROM identity.customer_device d
    WHERE d.customer_id = identity.session_actor(access_digest) AND d.revoked_at IS NULL
    ORDER BY d.last_seen_at DESC, d.id;
$$;

-- Revoke one of the signed-in customer's phones. False when it is not theirs or already ended.
CREATE FUNCTION identity.revoke_device(access_digest bytea, p_id uuid) RETURNS boolean
LANGUAGE plpgsql STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    actor uuid := identity.session_actor(access_digest);
BEGIN
    IF actor IS NULL THEN RETURN false; END IF;
    PERFORM 1 FROM identity.customer_device WHERE id = p_id AND customer_id = actor AND revoked_at IS NULL;
    IF NOT FOUND THEN RETURN false; END IF;
    PERFORM identity.end_device(p_id);
    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION identity.issue_device(uuid,uuid,text,bytea,bytea), identity.refresh_device(bytea,bytea,bytea),
    identity.end_device_session(bytea), identity.devices(bytea), identity.revoke_device(bytea,uuid) FROM PUBLIC;
