-- Phase F. Staff enrollment, password plus authenticator-code MFA, permissions and a wider audit.
-- V1 and V2 stay as applied. Run as zk_staff_owner. Nothing is ever deleted: rows gain end markers.

-- ---- one-time bootstrap and invitations --------------------------------------------------------------

-- At most one bootstrap, ever. The local tool refuses a second run.
CREATE TABLE staff.bootstrap (
    id integer PRIMARY KEY CHECK (id = 1),
    actor_id uuid NOT NULL UNIQUE REFERENCES staff.principal(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

-- Only a digest of the single-use enrollment link is stored.
CREATE TABLE staff.invitation (
    token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    actor_id uuid NOT NULL REFERENCES staff.principal(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    expires_at timestamptz NOT NULL,
    used_at timestamptz,
    withdrawn_at timestamptz,
    CHECK (expires_at > created_at AND expires_at <= created_at + interval '24 hours'),
    CHECK (used_at IS NULL OR withdrawn_at IS NULL)
);
CREATE INDEX invitation_actor ON staff.invitation(actor_id);

-- ---- credentials ---------------------------------------------------------------------------------

-- The authenticator secret must be readable by the login service to check codes. Only definer
-- functions below release it, and only for a live password challenge or a live MFA session.
CREATE TABLE staff.credential (
    actor_id uuid PRIMARY KEY REFERENCES staff.principal(id) ON DELETE RESTRICT,
    username text COLLATE "C" NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{3,32}$'),
    password_hash text NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
    totp_secret bytea NOT NULL CHECK (octet_length(totp_secret) = 20),
    totp_last_step bigint NOT NULL CHECK (totp_last_step >= 0),
    enrolled_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

-- A code is live while neither used nor revoked. A factor reset revokes every unused code.
CREATE TABLE staff.recovery_code (
    actor_id uuid NOT NULL REFERENCES staff.credential(actor_id) ON DELETE RESTRICT,
    code_hash bytea NOT NULL CHECK (octet_length(code_hash) = 32),
    used_at timestamptz,
    revoked_at timestamptz,
    PRIMARY KEY (actor_id, code_hash)
);

-- ---- permissions ---------------------------------------------------------------------------------

-- Deny by default. A grant or revocation advances the principal's grant version, which ends sessions.
CREATE TABLE staff.permission (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id uuid NOT NULL REFERENCES staff.principal(id) ON DELETE RESTRICT,
    permission text NOT NULL CHECK (permission IN ('OVERVIEW_READ','AUDIT_READ','VERIFY_REVIEW')),
    granted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    revoked_at timestamptz CHECK (revoked_at IS NULL OR revoked_at >= granted_at)
);
CREATE UNIQUE INDEX one_active_permission ON staff.permission(actor_id, permission) WHERE revoked_at IS NULL;

CREATE FUNCTION staff.permission_changed() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND (NEW.actor_id <> OLD.actor_id OR NEW.permission <> OLD.permission
                             OR NEW.granted_at <> OLD.granted_at OR OLD.revoked_at IS NOT NULL) THEN
        RAISE EXCEPTION 'A permission row only gains a revocation' USING ERRCODE = '23514';
    END IF;
    UPDATE staff.principal SET grant_version = grant_version + 1 WHERE id = NEW.actor_id;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION staff.permission_changed() FROM PUBLIC;
CREATE TRIGGER permission_version AFTER INSERT OR UPDATE ON staff.permission
    FOR EACH ROW EXECUTE FUNCTION staff.permission_changed();

-- ---- challenges, failures and sessions ----------------------------------------------------------

-- Issued after the password matched. Five minutes and five wrong codes at most. Used once.
CREATE TABLE staff.challenge (
    token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    actor_id uuid NOT NULL REFERENCES staff.principal(id) ON DELETE RESTRICT,
    issued_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
    used_at timestamptz
);
CREATE INDEX challenge_actor ON staff.challenge(actor_id, issued_at);

-- Failed sign-ins keyed by a digest of the typed username, so unknown names leave no readable trace.
CREATE TABLE staff.login_failure (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name_hash bytea NOT NULL CHECK (octet_length(name_hash) = 32),
    occurred_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE INDEX login_failure_recent ON staff.login_failure(name_hash, occurred_at);

-- Sensitive actions need a code entered within the last five minutes. A session opened with a
-- recovery code is restricted: no Command data, only setting up a new authenticator.
ALTER TABLE staff.login_session ADD COLUMN step_up_at timestamptz CHECK (step_up_at >= issued_at),
    ADD COLUMN restricted boolean NOT NULL DEFAULT false;

-- ---- audit ---------------------------------------------------------------------------------------

ALTER TABLE staff.access_audit
    DROP CONSTRAINT access_audit_operation_check,
    DROP CONSTRAINT access_audit_permission_check,
    DROP CONSTRAINT access_audit_target_check,
    DROP CONSTRAINT access_audit_outcome_check,
    DROP CONSTRAINT access_audit_reason_check,
    ALTER COLUMN reason DROP NOT NULL,
    ADD COLUMN subject text CHECK (subject IS NULL OR subject ~ '^[A-Za-z0-9_-]{1,64}$'),
    ADD CONSTRAINT access_audit_operation_check CHECK (operation IN
        ('READ','DECIDE','LOGIN','LOGOUT','ENROLL','GRANT','REVOKE','STEP_UP','FACTOR_RESET')),
    ADD CONSTRAINT access_audit_permission_check CHECK (permission IN
        ('OVERVIEW_READ','AUDIT_READ','VERIFY_REVIEW','NONE')),
    ADD CONSTRAINT access_audit_target_check CHECK (target ~ '^[A-Z0-9_]{3,40}$'),
    ADD CONSTRAINT access_audit_outcome_check CHECK (outcome IN ('ALLOWED','DENIED','SUCCEEDED','FAILED')),
    ADD CONSTRAINT access_audit_reason_check CHECK (reason IS NULL OR reason ~ '^[A-Z_]{3,40}$');

-- Append-only, even for the owner.
CREATE FUNCTION staff.audit_is_append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    RAISE EXCEPTION 'Staff audit is append-only' USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION staff.audit_is_append_only() FROM PUBLIC;
CREATE TRIGGER audit_append_only BEFORE UPDATE OR DELETE ON staff.access_audit
    FOR EACH ROW EXECUTE FUNCTION staff.audit_is_append_only();
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON staff.access_audit
    FOR EACH STATEMENT EXECUTE FUNCTION staff.audit_is_append_only();

CREATE FUNCTION staff.append_audit(p_actor uuid, p_trace uuid, p_operation text, p_permission text,
                                   p_target text, p_outcome text, p_reason text, p_subject text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    INSERT INTO staff.access_audit(actor_id, trace_id, operation, permission, target, outcome, reason, subject)
    VALUES (p_actor, p_trace, p_operation, p_permission, p_target, p_outcome, p_reason, p_subject);
$$;

-- ---- authorization -------------------------------------------------------------------------------

-- No audit: for use inside a Command transaction that already passed staff.authorize.
CREATE FUNCTION staff.actor_with(digest bytea, p_permission text, p_fresh boolean) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT s.actor_id FROM staff.login_session s
    JOIN staff.permission g ON g.actor_id = s.actor_id AND g.permission = p_permission AND g.revoked_at IS NULL
    WHERE s.actor_id = staff.current_actor(digest) AND s.token_hash = digest AND NOT s.restricted
      AND (NOT p_fresh OR greatest(s.issued_at, coalesce(s.step_up_at, s.issued_at))
                          > statement_timestamp() - interval '5 minutes');
$$;

-- Every Command request starts here, in its own committed transaction, so denials are audited too.
-- An allowed request also counts as activity for the ten-minute idle limit.
CREATE FUNCTION staff.authorize(digest bytea, p_permission text, p_fresh boolean, p_trace uuid, p_target text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := staff.current_actor(digest);
    v_operation text := CASE WHEN p_fresh THEN 'DECIDE' ELSE 'READ' END;
BEGIN
    IF v_actor IS NULL THEN RETURN 'UNAUTHENTICATED'; END IF;
    IF EXISTS (SELECT 1 FROM staff.login_session s WHERE s.token_hash = digest AND s.restricted) THEN
        PERFORM staff.append_audit(v_actor, p_trace, v_operation, p_permission, p_target, 'DENIED',
                                   'FACTOR_RESET_REQUIRED', NULL);
        RETURN 'FACTOR_RESET_REQUIRED';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM staff.permission g WHERE g.actor_id = v_actor
                   AND g.permission = p_permission AND g.revoked_at IS NULL) THEN
        PERFORM staff.append_audit(v_actor, p_trace, v_operation, p_permission, p_target, 'DENIED',
                                   'MISSING_PERMISSION', NULL);
        RETURN 'DENIED';
    END IF;
    UPDATE staff.login_session SET last_seen_at = greatest(last_seen_at, statement_timestamp())
        WHERE token_hash = digest;
    IF p_fresh AND staff.actor_with(digest, p_permission, true) IS NULL THEN
        PERFORM staff.append_audit(v_actor, p_trace, v_operation, p_permission, p_target, 'DENIED',
                                   'STEP_UP_REQUIRED', NULL);
        RETURN 'STEP_UP_REQUIRED';
    END IF;
    IF NOT p_fresh THEN
        PERFORM staff.append_audit(v_actor, p_trace, 'READ', p_permission, p_target, 'ALLOWED', NULL, NULL);
    END IF;
    RETURN 'ALLOWED';
END;
$$;

-- The signed-in staff member, their permissions and session clocks. Counts as activity.
CREATE FUNCTION staff.whoami(digest bytea)
RETURNS TABLE(r_username text, r_permissions text[], r_issued_at timestamptz, r_last_seen_at timestamptz,
              r_step_up_until timestamptz, r_restricted boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := staff.current_actor(digest);
BEGIN
    IF v_actor IS NULL THEN RETURN; END IF;
    UPDATE staff.login_session SET last_seen_at = greatest(last_seen_at, statement_timestamp())
        WHERE token_hash = digest;
    RETURN QUERY
        SELECT c.username,
               coalesce((SELECT array_agg(g.permission ORDER BY g.permission) FROM staff.permission g
                         WHERE g.actor_id = v_actor AND g.revoked_at IS NULL), ARRAY[]::text[]),
               s.issued_at, s.last_seen_at,
               greatest(s.issued_at, coalesce(s.step_up_at, s.issued_at)) + interval '5 minutes',
               s.restricted
        FROM staff.login_session s JOIN staff.credential c ON c.actor_id = s.actor_id
        WHERE s.token_hash = digest;
END;
$$;

-- ---- enrollment ----------------------------------------------------------------------------------

CREATE FUNCTION staff.invitation_open(digest bytea) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT EXISTS (SELECT 1 FROM staff.invitation i JOIN staff.principal p ON p.id = i.actor_id
                   WHERE i.token_hash = digest AND i.used_at IS NULL AND i.withdrawn_at IS NULL
                     AND statement_timestamp() < i.expires_at AND p.status = 'PENDING');
$$;

-- The caller proved the first authenticator code against p_secret before calling.
CREATE FUNCTION staff.enroll(digest bytea, p_username text, p_hash text, p_secret bytea, p_step bigint,
                             p_codes bytea[], p_trace uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid;
BEGIN
    SELECT i.actor_id INTO v_actor FROM staff.invitation i JOIN staff.principal p ON p.id = i.actor_id
        WHERE i.token_hash = digest AND i.used_at IS NULL AND i.withdrawn_at IS NULL
          AND statement_timestamp() < i.expires_at AND p.status = 'PENDING'
        FOR UPDATE OF i, p;
    IF v_actor IS NULL THEN RAISE EXCEPTION 'Invitation not valid' USING ERRCODE = 'ZKNFD'; END IF;
    IF cardinality(p_codes) <> 10 THEN RAISE EXCEPTION 'Ten recovery codes required' USING ERRCODE = 'ZKINV'; END IF;
    IF EXISTS (SELECT 1 FROM staff.credential c WHERE c.username = p_username) THEN
        RAISE EXCEPTION 'Username taken' USING ERRCODE = 'ZKCON';
    END IF;
    INSERT INTO staff.credential(actor_id, username, password_hash, totp_secret, totp_last_step)
        VALUES (v_actor, p_username, p_hash, p_secret, p_step);
    INSERT INTO staff.recovery_code(actor_id, code_hash) SELECT v_actor, c FROM unnest(p_codes) AS c;
    UPDATE staff.invitation SET used_at = statement_timestamp() WHERE token_hash = digest;
    UPDATE staff.principal SET status = 'ACTIVE' WHERE id = v_actor;
    PERFORM staff.append_audit(v_actor, p_trace, 'ENROLL', 'NONE', 'STAFF_ENROLLMENT', 'SUCCEEDED', NULL, NULL);
    RETURN v_actor;
END;
$$;

-- ---- sign-in -------------------------------------------------------------------------------------

-- Active, enrolled staff only. The password is compared by the caller.
CREATE FUNCTION staff.login_candidate(p_username text) RETURNS TABLE(r_actor uuid, r_hash text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT c.actor_id, c.password_hash FROM staff.credential c JOIN staff.principal p ON p.id = c.actor_id
    WHERE c.username = p_username AND p.status = 'ACTIVE';
$$;

-- Five failures in fifteen minutes lock that username until the oldest of them ages out.
CREATE FUNCTION staff.login_retry_after(p_name bytea) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT CASE WHEN count(*) >= 5
                THEN greatest(1, ceil(extract(epoch FROM min(f.occurred_at) + interval '15 minutes'
                                                 - statement_timestamp()))::integer) ELSE 0 END
    FROM (SELECT occurred_at FROM staff.login_failure
          WHERE name_hash = p_name AND occurred_at > statement_timestamp() - interval '15 minutes'
          ORDER BY occurred_at DESC LIMIT 5) f;
$$;

CREATE FUNCTION staff.record_login_failure(p_name bytea, p_actor uuid, p_trace uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    INSERT INTO staff.login_failure(name_hash) VALUES (p_name);
    IF p_actor IS NOT NULL THEN
        PERFORM staff.append_audit(p_actor, p_trace, 'LOGIN', 'NONE', 'STAFF_LOGIN', 'FAILED', 'BAD_PASSWORD', NULL);
    END IF;
END;
$$;

-- The caller verified the password for p_actor.
CREATE FUNCTION staff.begin_challenge(p_actor uuid, p_challenge bytea) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM staff.principal p JOIN staff.credential c ON c.actor_id = p.id
                   WHERE p.id = p_actor AND p.status = 'ACTIVE') THEN
        RAISE EXCEPTION 'Not an active staff member' USING ERRCODE = 'ZKAUT';
    END IF;
    INSERT INTO staff.challenge(token_hash, actor_id) VALUES (p_challenge, p_actor);
END;
$$;

CREATE FUNCTION staff.live_challenge(p_challenge bytea) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT c.actor_id FROM staff.challenge c JOIN staff.principal p ON p.id = c.actor_id
    WHERE c.token_hash = p_challenge AND c.used_at IS NULL AND c.attempts < 5 AND p.status = 'ACTIVE'
      AND statement_timestamp() < c.issued_at + interval '5 minutes';
$$;

-- Released only while a challenge or an MFA session is live.
CREATE FUNCTION staff.totp_material(p_challenge bytea, p_session bytea)
RETURNS TABLE(r_actor uuid, r_secret bytea, r_last_step bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT c.actor_id, c.totp_secret, c.totp_last_step FROM staff.credential c
    WHERE c.actor_id = coalesce(staff.live_challenge(p_challenge), staff.current_actor(p_session));
$$;

-- Wrong code. The fifth failure exhausts the challenge.
CREATE FUNCTION staff.challenge_failed(p_challenge bytea, p_trace uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid;
BEGIN
    UPDATE staff.challenge SET attempts = least(attempts + 1, 5)
        WHERE token_hash = p_challenge AND used_at IS NULL RETURNING actor_id INTO v_actor;
    IF v_actor IS NOT NULL THEN
        PERFORM staff.append_audit(v_actor, p_trace, 'LOGIN', 'NONE', 'STAFF_LOGIN', 'FAILED', 'BAD_CODE', NULL);
    END IF;
END;
$$;

-- Completes sign-in with either an authenticator step (p_step) or a recovery code digest (p_code).
-- Ends the staff member's other sessions: one Command session at a time.
CREATE FUNCTION staff.complete_challenge(p_challenge bytea, p_step bigint, p_code bytea, p_session bytea,
                                         p_trace uuid)
RETURNS TABLE(r_issued_at timestamptz, r_absolute_until timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid;
    v_version bigint;
    v_now timestamptz := statement_timestamp();
BEGIN
    IF (p_step IS NULL) = (p_code IS NULL) THEN
        RAISE EXCEPTION 'Exactly one factor' USING ERRCODE = 'ZKINV';
    END IF;
    SELECT c.actor_id INTO v_actor FROM staff.challenge c WHERE c.token_hash = p_challenge FOR UPDATE;
    IF v_actor IS NULL OR staff.live_challenge(p_challenge) IS NULL THEN
        RAISE EXCEPTION 'Challenge not valid' USING ERRCODE = 'ZKAUT';
    END IF;
    IF p_step IS NOT NULL THEN
        UPDATE staff.credential SET totp_last_step = p_step WHERE actor_id = v_actor AND totp_last_step < p_step;
        IF NOT FOUND THEN RAISE EXCEPTION 'Code already used' USING ERRCODE = 'ZKAUT'; END IF;
    ELSE
        UPDATE staff.recovery_code SET used_at = v_now
            WHERE actor_id = v_actor AND code_hash = p_code AND used_at IS NULL AND revoked_at IS NULL;
        IF NOT FOUND THEN RAISE EXCEPTION 'Recovery code not valid' USING ERRCODE = 'ZKAUT'; END IF;
    END IF;
    UPDATE staff.challenge SET used_at = v_now WHERE token_hash = p_challenge;
    UPDATE staff.login_session SET revoked_at = v_now WHERE actor_id = v_actor AND revoked_at IS NULL;
    SELECT p.grant_version INTO STRICT v_version FROM staff.principal p WHERE p.id = v_actor;
    INSERT INTO staff.login_session(actor_id, token_hash, grant_version, issued_at, last_seen_at, mfa_at, restricted)
        VALUES (v_actor, p_session, v_version, v_now, v_now, v_now, p_code IS NOT NULL);
    PERFORM staff.append_audit(v_actor, p_trace, 'LOGIN', 'NONE', 'STAFF_LOGIN', 'SUCCEEDED',
                               CASE WHEN p_code IS NOT NULL THEN 'RECOVERY_CODE' END, NULL);
    RETURN QUERY SELECT v_now, v_now + interval '4 hours';
END;
$$;

-- A fresh authenticator code for a sensitive action. Codes are never accepted twice.
CREATE FUNCTION staff.step_up(p_session bytea, p_step bigint, p_trace uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := staff.current_actor(p_session);
BEGIN
    IF v_actor IS NULL OR EXISTS (SELECT 1 FROM staff.login_session s WHERE s.token_hash = p_session AND s.restricted) THEN
        RAISE EXCEPTION 'Not signed in' USING ERRCODE = 'ZKAUT';
    END IF;
    UPDATE staff.credential SET totp_last_step = p_step WHERE actor_id = v_actor AND totp_last_step < p_step;
    IF NOT FOUND THEN
        PERFORM staff.append_audit(v_actor, p_trace, 'STEP_UP', 'NONE', 'STAFF_SESSION', 'FAILED', 'BAD_CODE', NULL);
        RETURN false;
    END IF;
    UPDATE staff.login_session SET step_up_at = statement_timestamp(),
                                   last_seen_at = greatest(last_seen_at, statement_timestamp())
        WHERE token_hash = p_session;
    PERFORM staff.append_audit(v_actor, p_trace, 'STEP_UP', 'NONE', 'STAFF_SESSION', 'SUCCEEDED', NULL, NULL);
    RETURN true;
END;
$$;

-- Records a wrong step-up code for an existing session.
CREATE FUNCTION staff.step_up_failed(p_session bytea, p_trace uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := staff.current_actor(p_session);
BEGIN
    IF v_actor IS NOT NULL THEN
        PERFORM staff.append_audit(v_actor, p_trace, 'STEP_UP', 'NONE', 'STAFF_SESSION', 'FAILED', 'BAD_CODE', NULL);
    END IF;
END;
$$;

-- Five wrong step-up codes in fifteen minutes end the session.
CREATE FUNCTION staff.step_up_failures(p_session bytea) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT count(*)::integer FROM staff.access_audit a
    WHERE a.actor_id = staff.current_actor(p_session) AND a.operation = 'STEP_UP' AND a.outcome = 'FAILED'
      AND a.occurred_at > statement_timestamp() - interval '15 minutes';
$$;

-- Restricted sessions only. The caller proved the first code against the new key. Replaces the key,
-- revokes every unused recovery code, stores ten new ones and ends every session of this person.
CREATE FUNCTION staff.reset_factor(p_session bytea, p_secret bytea, p_step bigint, p_codes bytea[], p_trace uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := staff.current_actor(p_session);
    v_now timestamptz := statement_timestamp();
BEGIN
    IF v_actor IS NULL OR NOT EXISTS (SELECT 1 FROM staff.login_session s WHERE s.token_hash = p_session
                                      AND s.restricted) THEN
        RAISE EXCEPTION 'Only a recovery session can reset the factor' USING ERRCODE = 'ZKAUT';
    END IF;
    IF cardinality(p_codes) <> 10 THEN RAISE EXCEPTION 'Ten recovery codes required' USING ERRCODE = 'ZKINV'; END IF;
    PERFORM 1 FROM staff.credential WHERE actor_id = v_actor FOR UPDATE;
    UPDATE staff.credential SET totp_secret = p_secret, totp_last_step = p_step WHERE actor_id = v_actor;
    UPDATE staff.recovery_code SET revoked_at = v_now
        WHERE actor_id = v_actor AND used_at IS NULL AND revoked_at IS NULL;
    INSERT INTO staff.recovery_code(actor_id, code_hash) SELECT v_actor, c FROM unnest(p_codes) AS c;
    UPDATE staff.login_session SET revoked_at = greatest(issued_at, v_now)
        WHERE actor_id = v_actor AND revoked_at IS NULL;
    PERFORM staff.append_audit(v_actor, p_trace, 'FACTOR_RESET', 'NONE', 'STAFF_FACTOR', 'SUCCEEDED', NULL, NULL);
END;
$$;

CREATE FUNCTION staff.logout(p_session bytea, p_trace uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid;
BEGIN
    UPDATE staff.login_session SET revoked_at = greatest(issued_at, statement_timestamp())
        WHERE token_hash = p_session AND revoked_at IS NULL RETURNING actor_id INTO v_actor;
    IF v_actor IS NOT NULL THEN
        PERFORM staff.append_audit(v_actor, p_trace, 'LOGOUT', 'NONE', 'STAFF_SESSION', 'SUCCEEDED', NULL, NULL);
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION staff.append_audit(uuid, uuid, text, text, text, text, text, text),
    staff.actor_with(bytea, text, boolean), staff.authorize(bytea, text, boolean, uuid, text),
    staff.whoami(bytea), staff.invitation_open(bytea),
    staff.enroll(bytea, text, text, bytea, bigint, bytea[], uuid), staff.login_candidate(text),
    staff.login_retry_after(bytea), staff.record_login_failure(bytea, uuid, uuid),
    staff.begin_challenge(uuid, bytea), staff.live_challenge(bytea), staff.totp_material(bytea, bytea),
    staff.challenge_failed(bytea, uuid), staff.complete_challenge(bytea, bigint, bytea, bytea, uuid),
    staff.step_up(bytea, bigint, uuid), staff.step_up_failed(bytea, uuid), staff.step_up_failures(bytea),
    staff.reset_factor(bytea, bytea, bigint, bytea[], uuid), staff.logout(bytea, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION staff.authorize(bytea, text, boolean, uuid, text), staff.whoami(bytea),
    staff.invitation_open(bytea), staff.enroll(bytea, text, text, bytea, bigint, bytea[], uuid),
    staff.login_candidate(text), staff.login_retry_after(bytea), staff.record_login_failure(bytea, uuid, uuid),
    staff.begin_challenge(uuid, bytea), staff.live_challenge(bytea), staff.totp_material(bytea, bytea),
    staff.challenge_failed(bytea, uuid), staff.complete_challenge(bytea, bigint, bytea, bytea, uuid),
    staff.step_up(bytea, bigint, uuid), staff.step_up_failed(bytea, uuid), staff.step_up_failures(bytea),
    staff.reset_factor(bytea, bytea, bigint, bytea[], uuid), staff.logout(bytea, uuid) TO zk_staff_auth;

GRANT USAGE ON SCHEMA staff TO zk_staff_auth;
