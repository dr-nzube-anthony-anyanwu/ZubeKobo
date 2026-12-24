-- Phase I: transaction approval and Security Centre. Separate history, owned by zk_security_owner.
-- Java verifies PINs (Argon2id with a pepper kept outside PostgreSQL) and passkeys (webauthn4j); this
-- schema keeps the durable state those checks depend on. No PIN, verifier, challenge or key material
-- leaves through any function other than the ones Java needs for verification.

-- Versioned security state, one row per customer, created on first use.
CREATE TABLE security.account (
    customer_id uuid PRIMARY KEY REFERENCES identity.customer(id) ON DELETE RESTRICT,
    credential_version integer NOT NULL DEFAULT 1 CHECK (credential_version > 0),
    window_start timestamptz NOT NULL DEFAULT '-infinity',
    locked_until timestamptz,
    frozen_at timestamptz,
    reset_allowed_until timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- PIN verifiers. At most one current PIN; replaced ones keep a revocation time and are never deleted.
CREATE TABLE security.pin (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES security.account(customer_id) ON DELETE RESTRICT,
    verifier text NOT NULL CHECK (verifier ~ '^\$argon2id\$v=19\$m=[0-9]+,t=[0-9]+,p=[0-9]+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$'),
    pepper_version smallint NOT NULL CHECK (pepper_version > 0),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    revoked_at timestamptz CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);
CREATE UNIQUE INDEX one_current_pin ON security.pin(customer_id) WHERE revoked_at IS NULL;

-- Every approval attempt, recorded before verification so parallel guesses count. PENDING counts as a
-- failure until finished, so a crash fails closed.
CREATE TABLE security.attempt (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES security.account(customer_id) ON DELETE RESTRICT,
    method text NOT NULL CHECK (method IN ('PIN', 'PASSKEY')),
    outcome text NOT NULL DEFAULT 'PENDING' CHECK (outcome IN ('PENDING', 'FAILED', 'SUCCEEDED')),
    session_hash bytea NOT NULL CHECK (octet_length(session_hash) = 32),
    at timestamptz NOT NULL DEFAULT clock_timestamp(),
    finished_at timestamptz
);
CREATE INDEX attempt_recent ON security.attempt(customer_id, at);

-- Fresh password re-entry, per session. Five minutes.
CREATE TABLE security.reauth (
    session_hash bytea PRIMARY KEY CHECK (octet_length(session_hash) = 32),
    customer_id uuid NOT NULL REFERENCES identity.customer(id) ON DELETE RESTRICT,
    at timestamptz NOT NULL
);

-- Forgot PIN: a staff member reviews; nobody sees or chooses the PIN.
CREATE TABLE security.recovery (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES security.account(customer_id) ON DELETE RESTRICT,
    status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'COMPLETED')),
    requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    decided_by uuid,
    decided_at timestamptz,
    reason text CHECK (reason IS NULL OR reason ~ '^[A-Z_]{3,40}$'),
    completed_at timestamptz
);
CREATE UNIQUE INDEX one_open_recovery ON security.recovery(customer_id) WHERE status IN ('PENDING', 'APPROVED');

-- Passkeys (WebAuthn). The record is webauthn4j's serialized attested credential data (public key only).
CREATE TABLE security.passkey (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES security.account(customer_id) ON DELETE RESTRICT,
    credential_id bytea NOT NULL UNIQUE CHECK (octet_length(credential_id) BETWEEN 16 AND 1023),
    record bytea NOT NULL CHECK (octet_length(record) BETWEEN 32 AND 4096),
    sign_count bigint NOT NULL DEFAULT 0 CHECK (sign_count >= 0),
    label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 40 AND label !~ '[[:cntrl:]]'),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    last_used_at timestamptz,
    revoked_at timestamptz
);

-- Single-use WebAuthn challenges, bound to the customer, session, purpose and exact action.
CREATE TABLE security.challenge (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES security.account(customer_id) ON DELETE RESTRICT,
    session_hash bytea NOT NULL CHECK (octet_length(session_hash) = 32),
    purpose text NOT NULL CHECK (purpose IN ('REGISTER', 'APPROVE')),
    binding text NOT NULL CHECK (binding ~ '^[0-9a-f]{64}$'),
    challenge bytea NOT NULL CHECK (octet_length(challenge) = 32),
    expires_at timestamptz NOT NULL,
    used_at timestamptz
);

-- A readable device label for each session, set at sign-in from the browser's own description.
CREATE TABLE security.session_label (
    session_hash bytea PRIMARY KEY CHECK (octet_length(session_hash) = 32),
    customer_id uuid NOT NULL REFERENCES identity.customer(id) ON DELETE RESTRICT,
    label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 60 AND label !~ '[[:cntrl:]]'),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- Security activity, append-only. Alerts are the events the customer must be told about.
CREATE TABLE security.event (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES identity.customer(id) ON DELETE RESTRICT,
    kind text NOT NULL CHECK (kind IN ('PIN_CREATED', 'PIN_CHANGED', 'PIN_RESET', 'PIN_FAILED', 'PIN_WARNING',
        'LOCKED', 'FROZEN', 'UNFROZEN', 'RECOVERY_REQUESTED', 'RECOVERY_APPROVED', 'RECOVERY_REJECTED',
        'PASSKEY_ADDED', 'PASSKEY_REMOVED', 'SESSION_REVOKED', 'SIGNED_OUT_EVERYWHERE', 'APPROVED', 'SHIELD_FLAG')),
    alert boolean NOT NULL,
    detail text CHECK (detail IS NULL OR (char_length(detail) <= 120 AND detail !~ '[[:cntrl:]]')),
    correlation uuid NOT NULL DEFAULT gen_random_uuid(),
    at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX event_by_customer ON security.event(customer_id, at DESC);
CREATE TABLE security.alert_seen (
    customer_id uuid NOT NULL REFERENCES identity.customer(id) ON DELETE RESTRICT,
    event_id uuid NOT NULL REFERENCES security.event(id) ON DELETE RESTRICT,
    seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (customer_id, event_id)
);

-- ZubeKobo Shield, observation mode: explainable rules recorded with reason codes, never enforced.
CREATE TABLE security.shield (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES identity.customer(id) ON DELETE RESTRICT,
    operation text NOT NULL CHECK (operation ~ '^[A-Z_]{3,30}$'),
    amount_kobo bigint NOT NULL CHECK (amount_kobo >= 0),
    target_hash text CHECK (target_hash IS NULL OR target_hash ~ '^[0-9a-f]{64}$'),
    session_hash bytea NOT NULL CHECK (octet_length(session_hash) = 32),
    reasons text[] NOT NULL,
    decision text NOT NULL DEFAULT 'OBSERVED' CHECK (decision = 'OBSERVED'),
    at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX shield_recent ON security.shield(customer_id, at DESC);

CREATE FUNCTION security.append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    RAISE EXCEPTION 'Security records are append-only' USING ERRCODE = 'ZKIMM';
END;
$$;
CREATE TRIGGER event_append_only BEFORE UPDATE OR DELETE ON security.event FOR EACH ROW EXECUTE FUNCTION security.append_only();
CREATE TRIGGER shield_append_only BEFORE UPDATE OR DELETE ON security.shield FOR EACH ROW EXECUTE FUNCTION security.append_only();
CREATE TRIGGER event_not_truncated BEFORE TRUNCATE ON security.event FOR EACH STATEMENT EXECUTE FUNCTION security.append_only();

-- ---- helpers -------------------------------------------------------------------------------------

CREATE FUNCTION security.actor(digest bytea) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := identity.session_actor(digest);
BEGIN
    IF v_actor IS NULL THEN RAISE EXCEPTION 'Not signed in' USING ERRCODE = 'ZKAUT'; END IF;
    RETURN v_actor;
END;
$$;

-- The customer's security row, locked for the rest of the transaction.
CREATE FUNCTION security.locked_account(v_actor uuid) RETURNS security.account
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    a security.account;
BEGIN
    INSERT INTO security.account(customer_id) VALUES (v_actor) ON CONFLICT DO NOTHING;
    SELECT * INTO STRICT a FROM security.account WHERE customer_id = v_actor FOR UPDATE;
    RETURN a;
END;
$$;

CREATE FUNCTION security.note(v_actor uuid, p_kind text, p_alert boolean, p_detail text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
    INSERT INTO security.event(customer_id, kind, alert, detail) VALUES (v_actor, p_kind, p_alert, p_detail);
$$;

CREATE FUNCTION security.fresh(digest bytea, v_actor uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    SELECT EXISTS (SELECT 1 FROM security.reauth r WHERE r.session_hash = digest AND r.customer_id = v_actor
                   AND r.at > clock_timestamp() - interval '5 minutes');
$$;

CREATE FUNCTION security.end_challenges(v_actor uuid) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
    UPDATE security.challenge SET used_at = clock_timestamp() WHERE customer_id = v_actor AND used_at IS NULL;
$$;

-- Ends every session of the customer (the session check compares this version).
CREATE FUNCTION security.end_sessions(v_actor uuid) RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
    UPDATE identity.customer SET auth_version = gen_random_uuid() WHERE id = v_actor;
$$;

-- ---- customer state ------------------------------------------------------------------------------

CREATE FUNCTION security.status(digest bytea)
RETURNS TABLE(r_pin boolean, r_version integer, r_frozen timestamptz, r_locked_until timestamptz, r_failures integer,
              r_fresh boolean, r_reset_allowed boolean, r_recovery text, r_passkeys integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
    a security.account;
BEGIN
    SELECT * INTO a FROM security.account WHERE customer_id = v_actor;
    RETURN QUERY SELECT
        EXISTS (SELECT 1 FROM security.pin p WHERE p.customer_id = v_actor AND p.revoked_at IS NULL),
        coalesce(a.credential_version, 1),
        a.frozen_at,
        CASE WHEN a.locked_until > clock_timestamp() THEN a.locked_until END,
        (SELECT count(*)::integer FROM security.attempt t WHERE t.customer_id = v_actor AND t.outcome <> 'SUCCEEDED'
           AND t.at > greatest(coalesce(a.window_start, '-infinity'), clock_timestamp() - interval '15 minutes')),
        security.fresh(digest, v_actor),
        coalesce(a.reset_allowed_until > clock_timestamp(), false),
        (SELECT r.status FROM security.recovery r WHERE r.customer_id = v_actor ORDER BY r.requested_at DESC LIMIT 1),
        (SELECT count(*)::integer FROM security.passkey k WHERE k.customer_id = v_actor AND k.revoked_at IS NULL);
END;
$$;

-- Java checked the password for this signed-in customer.
CREATE FUNCTION security.reauthenticated(digest bytea) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
BEGIN
    INSERT INTO security.reauth(session_hash, customer_id, at) VALUES (digest, v_actor, clock_timestamp())
    ON CONFLICT (session_hash) DO UPDATE SET at = excluded.at WHERE security.reauth.customer_id = v_actor;
END;
$$;

CREATE FUNCTION security.pin_material(digest bytea) RETURNS TABLE(r_verifier text, r_pepper smallint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT p.verifier, p.pepper_version FROM security.pin p
    WHERE p.customer_id = security.actor(digest) AND p.revoked_at IS NULL;
$$;

-- SETUP needs a fresh password check and no current PIN (two simultaneous setups: one wins).
-- CHANGE needs a fresh password check and, verified by Java in the same request, the old PIN.
-- RESET needs an approved recovery and a fresh password check in a session started after it.
CREATE FUNCTION security.set_pin(digest bytea, p_verifier text, p_pepper smallint, p_purpose text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
    a security.account := security.locked_account(v_actor);
    current_pin boolean;
BEGIN
    IF NOT security.fresh(digest, v_actor) THEN RAISE EXCEPTION 'Sign-in check needed' USING ERRCODE = 'ZKRAU'; END IF;
    current_pin := EXISTS (SELECT 1 FROM security.pin WHERE customer_id = v_actor AND revoked_at IS NULL);
    IF p_purpose = 'SETUP' THEN
        IF current_pin OR a.reset_allowed_until > clock_timestamp() THEN
            RAISE EXCEPTION 'A PIN already exists' USING ERRCODE = 'ZKCON';
        END IF;
        INSERT INTO security.pin(customer_id, verifier, pepper_version) VALUES (v_actor, p_verifier, p_pepper);
        PERFORM security.note(v_actor, 'PIN_CREATED', true, NULL);
        RETURN a.credential_version;
    ELSIF p_purpose = 'CHANGE' THEN
        IF NOT current_pin THEN RAISE EXCEPTION 'No PIN to change' USING ERRCODE = 'ZKCON'; END IF;
        UPDATE security.pin SET revoked_at = clock_timestamp() WHERE customer_id = v_actor AND revoked_at IS NULL;
        INSERT INTO security.pin(customer_id, verifier, pepper_version) VALUES (v_actor, p_verifier, p_pepper);
        UPDATE security.account SET credential_version = credential_version + 1 WHERE customer_id = v_actor;
        PERFORM security.end_challenges(v_actor);
        PERFORM security.note(v_actor, 'PIN_CHANGED', true, NULL);
        RETURN a.credential_version + 1;
    ELSIF p_purpose = 'RESET' THEN
        IF NOT coalesce(a.reset_allowed_until > clock_timestamp(), false) THEN
            RAISE EXCEPTION 'No approved reset' USING ERRCODE = 'ZKCON';
        END IF;
        INSERT INTO security.pin(customer_id, verifier, pepper_version) VALUES (v_actor, p_verifier, p_pepper);
        UPDATE security.account SET credential_version = credential_version + 1, reset_allowed_until = NULL
            WHERE customer_id = v_actor;
        UPDATE security.recovery SET status = 'COMPLETED', completed_at = clock_timestamp()
            WHERE customer_id = v_actor AND status = 'APPROVED';
        PERFORM security.note(v_actor, 'PIN_RESET', true, NULL);
        RETURN a.credential_version + 1;
    END IF;
    RAISE EXCEPTION 'Unknown purpose' USING ERRCODE = 'ZKINV';
END;
$$;

-- Reserve an attempt before verifying. Locked: no row, locked_until returned.
CREATE FUNCTION security.begin_attempt(digest bytea, p_method text)
RETURNS TABLE(r_attempt uuid, r_locked_until timestamptz, r_failures integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
    a security.account := security.locked_account(v_actor);
    failures integer;
    created uuid;
BEGIN
    IF a.locked_until > clock_timestamp() THEN
        RETURN QUERY SELECT NULL::uuid, a.locked_until, 5;
        RETURN;
    END IF;
    IF a.locked_until IS NOT NULL THEN
        -- The lock has expired: a new window starts.
        UPDATE security.account SET locked_until = NULL, window_start = a.locked_until WHERE customer_id = v_actor;
        a.window_start := a.locked_until;
    END IF;
    SELECT count(*)::integer INTO failures FROM security.attempt t
        WHERE t.customer_id = v_actor AND t.outcome <> 'SUCCEEDED'
          AND t.at > greatest(a.window_start, clock_timestamp() - interval '15 minutes');
    IF failures >= 5 THEN
        UPDATE security.account SET locked_until = clock_timestamp() + interval '15 minutes' WHERE customer_id = v_actor;
        RETURN QUERY SELECT NULL::uuid, clock_timestamp() + interval '15 minutes', failures;
        RETURN;
    END IF;
    INSERT INTO security.attempt(customer_id, method, session_hash) VALUES (v_actor, p_method, digest) RETURNING id INTO created;
    RETURN QUERY SELECT created, NULL::timestamptz, failures;
END;
$$;

-- Record the result. The fifth failure in 15 minutes locks approvals for 15 minutes; a third lockout in
-- a day keeps them locked until a staff recovery review.
CREATE FUNCTION security.finish_attempt(digest bytea, p_attempt uuid, p_ok boolean)
RETURNS TABLE(r_failures integer, r_locked_until timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
    a security.account := security.locked_account(v_actor);
    failures integer;
    lockouts integer;
    until timestamptz;
BEGIN
    UPDATE security.attempt SET outcome = CASE WHEN p_ok THEN 'SUCCEEDED' ELSE 'FAILED' END, finished_at = clock_timestamp()
        WHERE id = p_attempt AND customer_id = v_actor AND outcome = 'PENDING';
    IF NOT FOUND THEN RAISE EXCEPTION 'Unknown attempt' USING ERRCODE = 'ZKCON'; END IF;
    IF p_ok THEN
        UPDATE security.account SET window_start = clock_timestamp() WHERE customer_id = v_actor;
        RETURN QUERY SELECT 0, NULL::timestamptz;
        RETURN;
    END IF;
    SELECT count(*)::integer INTO failures FROM security.attempt t
        WHERE t.customer_id = v_actor AND t.outcome <> 'SUCCEEDED'
          AND t.at > greatest(a.window_start, clock_timestamp() - interval '15 minutes');
    PERFORM security.note(v_actor, 'PIN_FAILED', false, NULL);
    IF failures = 3 THEN PERFORM security.note(v_actor, 'PIN_WARNING', true, 'Three wrong attempts. Two more lock approvals.'); END IF;
    IF failures >= 5 THEN
        SELECT count(*)::integer INTO lockouts FROM security.event e
            WHERE e.customer_id = v_actor AND e.kind = 'LOCKED' AND e.at > clock_timestamp() - interval '1 day';
        until := CASE WHEN lockouts >= 2 THEN 'infinity'::timestamptz ELSE clock_timestamp() + interval '15 minutes' END;
        UPDATE security.account SET locked_until = until WHERE customer_id = v_actor;
        PERFORM security.end_challenges(v_actor);
        PERFORM security.note(v_actor, 'LOCKED', true,
            CASE WHEN lockouts >= 2 THEN 'Locked until a recovery review.' ELSE 'Approvals locked for 15 minutes.' END);
        RETURN QUERY SELECT failures, until;
        RETURN;
    END IF;
    RETURN QUERY SELECT failures, NULL::timestamptz;
END;
$$;

-- Emergency freeze works from any signed-in session, even while approvals are locked.
CREATE FUNCTION security.freeze(digest bytea) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
    a security.account := security.locked_account(v_actor);
BEGIN
    IF a.frozen_at IS NOT NULL THEN RETURN; END IF;
    UPDATE security.account SET frozen_at = clock_timestamp() WHERE customer_id = v_actor;
    PERFORM security.end_challenges(v_actor);
    PERFORM security.note(v_actor, 'FROZEN', true, 'Outgoing payments are frozen.');
END;
$$;

-- Java verified a fresh password check plus a PIN or passkey in this request.
CREATE FUNCTION security.unfreeze(digest bytea) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
    a security.account := security.locked_account(v_actor);
BEGIN
    IF NOT security.fresh(digest, v_actor) THEN RAISE EXCEPTION 'Sign-in check needed' USING ERRCODE = 'ZKRAU'; END IF;
    IF a.frozen_at IS NULL THEN RETURN; END IF;
    UPDATE security.account SET frozen_at = NULL WHERE customer_id = v_actor;
    PERFORM security.note(v_actor, 'UNFROZEN', true, 'Outgoing payments are allowed again.');
END;
$$;

CREATE FUNCTION security.request_recovery(digest bytea) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
    a security.account := security.locked_account(v_actor);
    open_status text;
BEGIN
    IF NOT security.fresh(digest, v_actor) THEN RAISE EXCEPTION 'Sign-in check needed' USING ERRCODE = 'ZKRAU'; END IF;
    SELECT status INTO open_status FROM security.recovery WHERE customer_id = v_actor AND status IN ('PENDING', 'APPROVED');
    IF FOUND THEN RETURN open_status; END IF;
    INSERT INTO security.recovery(customer_id) VALUES (v_actor);
    PERFORM security.note(v_actor, 'RECOVERY_REQUESTED', true, 'A PIN reset was requested. A reviewer will check it.');
    RETURN 'PENDING';
END;
$$;

-- ---- sessions ------------------------------------------------------------------------------------

CREATE FUNCTION security.label_session(digest bytea, p_label text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
BEGIN
    INSERT INTO security.session_label(session_hash, customer_id, label) VALUES (digest, v_actor, p_label)
    ON CONFLICT (session_hash) DO NOTHING;
END;
$$;

CREATE FUNCTION security.sessions(digest bytea)
RETURNS TABLE(r_id uuid, r_issued timestamptz, r_active_until timestamptz, r_label text, r_current boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT s.id, s.issued_at, s.idle_until, coalesce(l.label, 'Unknown browser'), s.token_hash = digest
    FROM identity.login_session s
    JOIN identity.customer c ON c.id = s.customer_id
    LEFT JOIN security.session_label l ON l.session_hash = s.token_hash
    WHERE s.customer_id = security.actor(digest) AND s.revoked_at IS NULL AND s.auth_version = c.auth_version
      AND s.idle_until > clock_timestamp() AND s.absolute_until > clock_timestamp()
    ORDER BY s.issued_at DESC;
$$;

CREATE FUNCTION security.revoke_session(digest bytea, p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
BEGIN
    UPDATE identity.login_session SET revoked_at = greatest(issued_at, clock_timestamp())
        WHERE id = p_id AND customer_id = v_actor AND revoked_at IS NULL;
    IF NOT FOUND THEN RETURN false; END IF;
    PERFORM security.note(v_actor, 'SESSION_REVOKED', true, 'A signed-in session was ended.');
    RETURN true;
END;
$$;

CREATE FUNCTION security.sign_out_everywhere(digest bytea) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
BEGIN
    PERFORM security.locked_account(v_actor);
    PERFORM security.end_challenges(v_actor);
    PERFORM security.note(v_actor, 'SIGNED_OUT_EVERYWHERE', true, 'Every session was signed out.');
    PERFORM security.end_sessions(v_actor);
END;
$$;

-- ---- passkeys ------------------------------------------------------------------------------------

CREATE FUNCTION security.new_challenge(digest bytea, p_purpose text, p_binding text, p_challenge bytea) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
    created uuid;
BEGIN
    PERFORM security.locked_account(v_actor);
    IF (SELECT count(*) FROM security.challenge WHERE customer_id = v_actor AND used_at IS NULL
          AND expires_at > clock_timestamp()) >= 10 THEN
        RAISE EXCEPTION 'Too many open challenges' USING ERRCODE = 'ZKLIM';
    END IF;
    INSERT INTO security.challenge(customer_id, session_hash, purpose, binding, challenge, expires_at)
        VALUES (v_actor, digest, p_purpose, p_binding, p_challenge, clock_timestamp() + interval '2 minutes')
        RETURNING id INTO created;
    RETURN created;
END;
$$;

-- Atomically use a challenge once: same customer, session, purpose and action, not expired.
CREATE FUNCTION security.take_challenge(digest bytea, p_id uuid, p_purpose text, p_binding text) RETURNS bytea
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    UPDATE security.challenge SET used_at = clock_timestamp()
    WHERE id = p_id AND customer_id = security.actor(digest) AND session_hash = digest AND purpose = p_purpose
      AND binding = p_binding AND used_at IS NULL AND expires_at > clock_timestamp()
    RETURNING challenge;
$$;

CREATE FUNCTION security.add_passkey(digest bytea, p_credential bytea, p_record bytea, p_count bigint, p_label text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
    created uuid;
BEGIN
    PERFORM security.locked_account(v_actor);
    IF NOT security.fresh(digest, v_actor) THEN RAISE EXCEPTION 'Sign-in check needed' USING ERRCODE = 'ZKRAU'; END IF;
    IF (SELECT count(*) FROM security.passkey WHERE customer_id = v_actor AND revoked_at IS NULL) >= 10 THEN
        RAISE EXCEPTION 'Too many passkeys' USING ERRCODE = 'ZKLIM';
    END IF;
    INSERT INTO security.passkey(customer_id, credential_id, record, sign_count, label)
        VALUES (v_actor, p_credential, p_record, p_count, p_label) RETURNING id INTO created;
    PERFORM security.note(v_actor, 'PASSKEY_ADDED', true, 'A passkey was added: ' || p_label);
    RETURN created;
END;
$$;

CREATE FUNCTION security.passkeys(digest bytea)
RETURNS TABLE(r_id uuid, r_label text, r_created timestamptz, r_last_used timestamptz, r_credential bytea)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT k.id, k.label, k.created_at, k.last_used_at, k.credential_id FROM security.passkey k
    WHERE k.customer_id = security.actor(digest) AND k.revoked_at IS NULL ORDER BY k.created_at;
$$;

CREATE FUNCTION security.passkey_record(digest bytea, p_credential bytea)
RETURNS TABLE(r_id uuid, r_record bytea, r_sign_count bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT k.id, k.record, k.sign_count FROM security.passkey k
    WHERE k.customer_id = security.actor(digest) AND k.credential_id = p_credential AND k.revoked_at IS NULL;
$$;

CREATE FUNCTION security.passkey_used(digest bytea, p_id uuid, p_count bigint) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    UPDATE security.passkey SET sign_count = greatest(sign_count, p_count), last_used_at = clock_timestamp()
    WHERE id = p_id AND customer_id = security.actor(digest) AND revoked_at IS NULL;
$$;

CREATE FUNCTION security.revoke_passkey(digest bytea, p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
    v_label text;
BEGIN
    IF NOT security.fresh(digest, v_actor) THEN RAISE EXCEPTION 'Sign-in check needed' USING ERRCODE = 'ZKRAU'; END IF;
    UPDATE security.passkey SET revoked_at = clock_timestamp()
        WHERE id = p_id AND customer_id = v_actor AND revoked_at IS NULL RETURNING label INTO v_label;
    IF NOT FOUND THEN RETURN false; END IF;
    PERFORM security.end_challenges(v_actor);
    PERFORM security.note(v_actor, 'PASSKEY_REMOVED', true, 'A passkey was removed: ' || v_label);
    RETURN true;
END;
$$;

-- ---- activity, alerts and Shield -----------------------------------------------------------------

CREATE FUNCTION security.events(digest bytea, p_limit integer)
RETURNS TABLE(r_id uuid, r_kind text, r_alert boolean, r_detail text, r_at timestamptz, r_seen boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT e.id, e.kind, e.alert, e.detail, e.at,
           EXISTS (SELECT 1 FROM security.alert_seen s WHERE s.customer_id = e.customer_id AND s.event_id = e.id)
    FROM security.event e WHERE e.customer_id = security.actor(digest) AND e.kind NOT IN ('PIN_FAILED', 'SHIELD_FLAG')
    ORDER BY e.at DESC LIMIT least(greatest(p_limit, 1), 100);
$$;

CREATE FUNCTION security.seen(digest bytea, p_event uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
    marked integer;
BEGIN
    INSERT INTO security.alert_seen(customer_id, event_id)
        SELECT v_actor, e.id FROM security.event e
        WHERE e.customer_id = v_actor AND e.alert AND (p_event IS NULL OR e.id = p_event)
        ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS marked = ROW_COUNT;
    RETURN marked;
END;
$$;

-- Observation only: explainable reasons, recorded and returned, never used to allow or refuse.
CREATE FUNCTION security.observe(digest bytea, p_operation text, p_amount bigint, p_target_hash text) RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
    usual numeric;
    reasons text[] := ARRAY[]::text[];
BEGIN
    SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY amount_kobo) INTO usual
        FROM (SELECT amount_kobo FROM security.shield WHERE customer_id = v_actor AND amount_kobo > 0
              ORDER BY at DESC LIMIT 20) recent;
    IF usual IS NOT NULL AND p_amount > 5 * usual AND p_amount >= 5000000 THEN reasons := array_append(reasons, 'LARGE_VS_USUAL'); END IF;
    IF p_target_hash IS NOT NULL AND NOT EXISTS (SELECT 1 FROM security.shield WHERE customer_id = v_actor
            AND target_hash = p_target_hash) THEN reasons := array_append(reasons, 'NEW_RECIPIENT'); END IF;
    IF (SELECT count(*) FROM security.shield WHERE customer_id = v_actor AND at > clock_timestamp() - interval '10 minutes') >= 5
        THEN reasons := array_append(reasons, 'VELOCITY'); END IF;
    IF (SELECT count(*) FROM security.attempt WHERE customer_id = v_actor AND outcome = 'FAILED'
            AND at > clock_timestamp() - interval '15 minutes') >= 2 THEN reasons := array_append(reasons, 'RECENT_FAILURES'); END IF;
    IF EXISTS (SELECT 1 FROM security.event WHERE customer_id = v_actor AND kind IN ('PIN_RESET', 'PASSKEY_ADDED', 'PIN_CHANGED')
            AND at > clock_timestamp() - interval '1 day') THEN reasons := array_append(reasons, 'RECENT_RECOVERY'); END IF;
    IF NOT EXISTS (SELECT 1 FROM security.session_label l WHERE l.customer_id = v_actor
            AND l.label = (SELECT label FROM security.session_label WHERE session_hash = digest)
            AND l.created_at < clock_timestamp() - interval '1 day') THEN reasons := array_append(reasons, 'UNFAMILIAR_DEVICE'); END IF;
    INSERT INTO security.shield(customer_id, operation, amount_kobo, target_hash, session_hash, reasons)
        VALUES (v_actor, p_operation, p_amount, p_target_hash, digest, reasons);
    IF cardinality(reasons) >= 2 THEN
        PERFORM security.note(v_actor, 'SHIELD_FLAG', false, array_to_string(reasons, ' '));
    END IF;
    RETURN reasons;
END;
$$;

-- ---- staff: recovery review and the masked activity feed -----------------------------------------

CREATE FUNCTION security.recovery_queue(staff_digest bytea)
RETURNS TABLE(r_id uuid, r_requested timestamptz, r_customer text, r_status text, r_failures_today integer, r_lockouts_today integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF staff.actor_with(staff_digest, 'SECURITY_REVIEW', false) IS NULL THEN
        RAISE EXCEPTION 'Not permitted' USING ERRCODE = 'ZKDNY';
    END IF;
    RETURN QUERY
        SELECT r.id, r.requested_at,
               left(p.display_name, 1) || '••• · ' || left(p.username, 2) || '•••',
               r.status,
               (SELECT count(*)::integer FROM security.attempt t WHERE t.customer_id = r.customer_id AND t.outcome = 'FAILED'
                  AND t.at > clock_timestamp() - interval '1 day'),
               (SELECT count(*)::integer FROM security.event e WHERE e.customer_id = r.customer_id AND e.kind = 'LOCKED'
                  AND e.at > clock_timestamp() - interval '1 day')
        FROM security.recovery r JOIN identity.customer_profile p ON p.customer_id = r.customer_id
        WHERE r.status = 'PENDING' ORDER BY r.requested_at;
END;
$$;

-- Approving revokes the current PIN, ends every session, lifts the lock and allows the customer to
-- choose a new PIN after signing in again, within a day. The reviewer never sees or sets a PIN.
CREATE FUNCTION security.decide_recovery(staff_digest bytea, p_id uuid, p_approve boolean, p_reason text, p_trace uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_staff uuid := staff.actor_with(staff_digest, 'SECURITY_REVIEW', true);
    r security.recovery;
BEGIN
    IF v_staff IS NULL THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE = 'ZKDNY'; END IF;
    SELECT * INTO r FROM security.recovery WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'No such request' USING ERRCODE = 'ZKNFD'; END IF;
    IF r.status <> 'PENDING' THEN RAISE EXCEPTION 'Already decided' USING ERRCODE = 'ZKDON'; END IF;
    PERFORM security.locked_account(r.customer_id);
    IF p_approve THEN
        UPDATE security.recovery SET status = 'APPROVED', decided_by = v_staff, decided_at = clock_timestamp(),
            reason = coalesce(p_reason, 'IDENTITY_CONFIRMED') WHERE id = p_id;
        UPDATE security.pin SET revoked_at = clock_timestamp() WHERE customer_id = r.customer_id AND revoked_at IS NULL;
        UPDATE security.account SET credential_version = credential_version + 1, locked_until = NULL,
            window_start = clock_timestamp(), reset_allowed_until = clock_timestamp() + interval '1 day'
            WHERE customer_id = r.customer_id;
        PERFORM security.end_challenges(r.customer_id);
        PERFORM security.end_sessions(r.customer_id);
        PERFORM security.note(r.customer_id, 'RECOVERY_APPROVED', true, 'Your PIN reset was approved. Sign in to choose a new PIN.');
    ELSE
        UPDATE security.recovery SET status = 'REJECTED', decided_by = v_staff, decided_at = clock_timestamp(),
            reason = coalesce(p_reason, 'NOT_CONFIRMED') WHERE id = p_id;
        PERFORM security.note(r.customer_id, 'RECOVERY_REJECTED', true, 'Your PIN reset was not approved.');
    END IF;
    PERFORM staff.append_audit(v_staff, p_trace, 'DECIDE', 'SECURITY_REVIEW', 'PIN_RECOVERY', 'SUCCEEDED',
        CASE WHEN p_approve THEN 'APPROVED' ELSE 'REJECTED' END, p_id::text);
    RETURN CASE WHEN p_approve THEN 'APPROVED' ELSE 'REJECTED' END;
END;
$$;

CREATE FUNCTION security.activity_feed(staff_digest bytea)
RETURNS TABLE(r_at timestamptz, r_kind text, r_customer text, r_correlation uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF staff.actor_with(staff_digest, 'SECURITY_REVIEW', false) IS NULL THEN
        RAISE EXCEPTION 'Not permitted' USING ERRCODE = 'ZKDNY';
    END IF;
    RETURN QUERY
        SELECT e.at, e.kind, left(p.display_name, 1) || '••• · ' || left(p.username, 2) || '•••', e.correlation
        FROM security.event e JOIN identity.customer_profile p ON p.customer_id = e.customer_id
        WHERE e.kind IN ('LOCKED', 'FROZEN', 'UNFROZEN', 'RECOVERY_REQUESTED', 'RECOVERY_APPROVED', 'RECOVERY_REJECTED',
                         'PIN_RESET', 'PASSKEY_ADDED', 'PASSKEY_REMOVED', 'SIGNED_OUT_EVERYWHERE', 'SHIELD_FLAG')
        ORDER BY e.at DESC LIMIT 50;
END;
$$;

CREATE FUNCTION security.shield_summary(staff_digest bytea)
RETURNS TABLE(r_reason text, r_count integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF staff.actor_with(staff_digest, 'SECURITY_REVIEW', false) IS NULL THEN
        RAISE EXCEPTION 'Not permitted' USING ERRCODE = 'ZKDNY';
    END IF;
    RETURN QUERY
        SELECT reason, count(*)::integer FROM security.shield, unnest(reasons) reason
        WHERE at > clock_timestamp() - interval '7 days' GROUP BY reason ORDER BY count(*) DESC;
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA security FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security.status(bytea), security.reauthenticated(bytea), security.pin_material(bytea),
    security.set_pin(bytea, text, smallint, text), security.begin_attempt(bytea, text),
    security.finish_attempt(bytea, uuid, boolean), security.freeze(bytea), security.unfreeze(bytea),
    security.request_recovery(bytea), security.label_session(bytea, text), security.sessions(bytea),
    security.revoke_session(bytea, uuid), security.sign_out_everywhere(bytea),
    security.new_challenge(bytea, text, text, bytea), security.take_challenge(bytea, uuid, text, text),
    security.add_passkey(bytea, bytea, bytea, bigint, text), security.passkeys(bytea),
    security.passkey_record(bytea, bytea), security.passkey_used(bytea, uuid, bigint),
    security.revoke_passkey(bytea, uuid), security.events(bytea, integer), security.seen(bytea, uuid),
    security.observe(bytea, text, bigint, text) TO zk_security_app;
GRANT EXECUTE ON FUNCTION security.recovery_queue(bytea), security.decide_recovery(bytea, uuid, boolean, text, uuid),
    security.activity_feed(bytea), security.shield_summary(bytea) TO zk_security_staff;
