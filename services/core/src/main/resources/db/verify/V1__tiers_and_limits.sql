-- Separate verify history. Run as zk_verify_owner. Simulation only: fixture codes, never real identity data.

-- Versioned simulation limits from docs/KYC.md, in kobo. Not regulatory figures.
CREATE TABLE verify.limit_policy (
    version integer NOT NULL CHECK (version >= 1),
    tier text NOT NULL CHECK (tier IN ('UNVERIFIED','TIER_1','TIER_2','TIER_3')),
    per_payment_kobo bigint NOT NULL CHECK (per_payment_kobo >= 0),
    daily_kobo bigint NOT NULL CHECK (daily_kobo >= per_payment_kobo),
    effective_from timestamptz NOT NULL CHECK (isfinite(effective_from)),
    PRIMARY KEY (version, tier)
);
INSERT INTO verify.limit_policy VALUES
    (1, 'UNVERIFIED', 0, 0, '2026-12-23 00:00:00+01'),
    (1, 'TIER_1', 2500000, 5000000, '2026-12-23 00:00:00+01'),
    (1, 'TIER_2', 10000000, 20000000, '2026-12-23 00:00:00+01'),
    (1, 'TIER_3', 50000000, 100000000, '2026-12-23 00:00:00+01');

-- Allowlisted synthetic fixtures. Phase B seeds Tier 1 only.
CREATE TABLE verify.fixture (
    code text PRIMARY KEY CHECK (code ~ '^DEMO-[A-Z]+-[0-9]{2}$'),
    tier text NOT NULL CHECK (tier IN ('TIER_1','TIER_2','TIER_3')),
    label text NOT NULL
);
INSERT INTO verify.fixture VALUES
    ('DEMO-ID-01', 'TIER_1', 'Sample identity A · details match'),
    ('DEMO-ID-02', 'TIER_1', 'Sample identity B · name does not match'),
    ('DEMO-ID-03', 'TIER_1', 'Sample identity C · document expired');

CREATE TABLE verify.customer_tier (
    customer_id uuid PRIMARY KEY REFERENCES identity.customer_profile(customer_id) ON DELETE RESTRICT,
    tier text NOT NULL DEFAULT 'UNVERIFIED' CHECK (tier IN ('UNVERIFIED','TIER_1','TIER_2','TIER_3')),
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    changed_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

-- Append-only history: creation, submissions and decisions.
CREATE TABLE verify.event (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES verify.customer_tier(customer_id) ON DELETE RESTRICT,
    kind text NOT NULL CHECK (kind IN ('CREATED','SUBMITTED','APPROVED','REJECTED')),
    actor text NOT NULL CHECK (actor IN ('SYSTEM','CUSTOMER','SIMULATED_VERIFIER','STAFF')),
    request_key uuid,
    from_tier text,
    to_tier text,
    fixture text REFERENCES verify.fixture(code),
    reason text CHECK (reason IS NULL OR reason ~ '^[A-Z_]{3,40}$'),
    occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK ((kind = 'CREATED') = (request_key IS NULL))
);
CREATE UNIQUE INDEX one_submission ON verify.event(customer_id, request_key) WHERE kind = 'SUBMITTED';
CREATE UNIQUE INDEX one_decision ON verify.event(customer_id, request_key) WHERE kind IN ('APPROVED','REJECTED');
CREATE INDEX event_by_customer ON verify.event(customer_id, occurred_at);

-- Existing customers start Unverified. Nothing else about them changes.
INSERT INTO verify.customer_tier(customer_id) SELECT customer_id FROM identity.customer_profile;
INSERT INTO verify.event(customer_id, kind, actor, to_tier)
    SELECT customer_id, 'CREATED', 'SYSTEM', 'UNVERIFIED' FROM verify.customer_tier;

-- New customers start Unverified inside their registration transaction.
CREATE FUNCTION verify.enroll() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    INSERT INTO verify.customer_tier(customer_id) VALUES (NEW.customer_id);
    INSERT INTO verify.event(customer_id, kind, actor, to_tier) VALUES (NEW.customer_id, 'CREATED', 'SYSTEM', 'UNVERIFIED');
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION verify.enroll() FROM PUBLIC;
CREATE TRIGGER verify_enroll AFTER INSERT ON identity.customer_profile
    FOR EACH ROW EXECUTE FUNCTION verify.enroll();

CREATE FUNCTION verify.next_tier(current_tier text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
    SELECT CASE current_tier WHEN 'UNVERIFIED' THEN 'TIER_1' WHEN 'TIER_1' THEN 'TIER_2'
                             WHEN 'TIER_2' THEN 'TIER_3' END;
$$;

CREATE FUNCTION verify.lagos_day_start(moment timestamptz) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    SELECT date_trunc('day', moment AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos';
$$;

-- Customer submission. Errors use ZK* SQLSTATEs that Java maps to HTTP answers.
-- Every submission and decision for one customer takes the same exclusive advisory lock.
-- Payments take it shared, so a payment and a tier change never interleave.
CREATE FUNCTION verify.submit(digest bytea, p_key uuid, p_target text, p_fixture text)
RETURNS TABLE(r_customer uuid, r_outcome text, r_reason text, r_tier text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid;
    current_tier text;
    prior record;
    decided record;
    today integer;
BEGIN
    v_actor := identity.session_actor(digest);
    IF v_actor IS NULL THEN RAISE EXCEPTION 'Not signed in' USING ERRCODE = 'ZKAUT'; END IF;
    PERFORM pg_advisory_xact_lock(7401, hashtext(v_actor::text));
    SELECT t.tier INTO STRICT current_tier FROM verify.customer_tier t WHERE t.customer_id = v_actor;

    SELECT e.to_tier, e.fixture INTO prior FROM verify.event e
        WHERE e.customer_id = v_actor AND e.request_key = p_key AND e.kind = 'SUBMITTED';
    IF FOUND THEN
        IF prior.to_tier IS DISTINCT FROM p_target OR prior.fixture IS DISTINCT FROM p_fixture THEN
            RAISE EXCEPTION 'Request key reused with different details' USING ERRCODE = 'ZKCON';
        END IF;
        SELECT e.kind, e.reason INTO decided FROM verify.event e
            WHERE e.customer_id = v_actor AND e.request_key = p_key AND e.kind IN ('APPROVED','REJECTED');
        IF FOUND THEN
            RETURN QUERY SELECT v_actor, decided.kind, decided.reason, current_tier;
        ELSE
            RETURN QUERY SELECT v_actor, 'SUBMITTED'::text, NULL::text, current_tier;
        END IF;
        RETURN;
    END IF;

    IF verify.next_tier(current_tier) IS DISTINCT FROM p_target THEN
        RAISE EXCEPTION 'Only the next tier can be requested' USING ERRCODE = 'ZKINV';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM verify.fixture f WHERE f.code = p_fixture AND f.tier = p_target) THEN
        RAISE EXCEPTION 'Unknown fixture for this tier' USING ERRCODE = 'ZKINV';
    END IF;
    IF EXISTS (SELECT 1 FROM verify.event s WHERE s.customer_id = v_actor AND s.kind = 'SUBMITTED'
               AND NOT EXISTS (SELECT 1 FROM verify.event d WHERE d.customer_id = v_actor
                               AND d.request_key = s.request_key AND d.kind IN ('APPROVED','REJECTED'))) THEN
        RAISE EXCEPTION 'An application is already open' USING ERRCODE = 'ZKOPN';
    END IF;
    SELECT count(*) INTO today FROM verify.event e
        WHERE e.customer_id = v_actor AND e.kind = 'SUBMITTED'
          AND e.occurred_at >= verify.lagos_day_start(clock_timestamp());
    IF today >= 5 THEN RAISE EXCEPTION 'Too many applications today' USING ERRCODE = 'ZKLIM'; END IF;

    INSERT INTO verify.event(customer_id, kind, actor, request_key, from_tier, to_tier, fixture)
        VALUES (v_actor, 'SUBMITTED', 'CUSTOMER', p_key, current_tier, p_target, p_fixture);
    RETURN QUERY SELECT v_actor, 'SUBMITTED'::text, NULL::text, current_tier;
END;
$$;

-- Decider only. Idempotent per request key. A stale application (tier changed since submission) is rejected.
CREATE FUNCTION verify.record_decision(p_customer uuid, p_key uuid, p_approved boolean, p_reason text)
RETURNS TABLE(r_tier text, r_outcome text, r_reason text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    submitted record;
    decided record;
    current_tier text;
BEGIN
    IF p_approved = (p_reason IS NOT NULL) THEN
        RAISE EXCEPTION 'Approval has no reason and rejection needs one' USING ERRCODE = 'ZKINV';
    END IF;
    PERFORM pg_advisory_xact_lock(7401, hashtext(p_customer::text));
    SELECT e.from_tier, e.to_tier INTO submitted FROM verify.event e
        WHERE e.customer_id = p_customer AND e.request_key = p_key AND e.kind = 'SUBMITTED';
    IF NOT FOUND THEN RAISE EXCEPTION 'No such application' USING ERRCODE = 'ZKNFD'; END IF;
    SELECT t.tier INTO STRICT current_tier FROM verify.customer_tier t WHERE t.customer_id = p_customer FOR UPDATE;

    SELECT e.kind, e.reason INTO decided FROM verify.event e
        WHERE e.customer_id = p_customer AND e.request_key = p_key AND e.kind IN ('APPROVED','REJECTED');
    IF FOUND THEN
        RETURN QUERY SELECT current_tier, decided.kind, decided.reason;
        RETURN;
    END IF;

    IF current_tier IS DISTINCT FROM submitted.from_tier THEN
        INSERT INTO verify.event(customer_id, kind, actor, request_key, from_tier, to_tier, reason)
            VALUES (p_customer, 'REJECTED', 'SIMULATED_VERIFIER', p_key, current_tier, submitted.to_tier,
                    'STALE_APPLICATION');
        RETURN QUERY SELECT current_tier, 'REJECTED'::text, 'STALE_APPLICATION'::text;
        RETURN;
    END IF;

    IF p_approved THEN
        UPDATE verify.customer_tier t SET tier = submitted.to_tier, version = t.version + 1,
               changed_at = clock_timestamp()
            WHERE t.customer_id = p_customer;
        INSERT INTO verify.event(customer_id, kind, actor, request_key, from_tier, to_tier)
            VALUES (p_customer, 'APPROVED', 'SIMULATED_VERIFIER', p_key, current_tier, submitted.to_tier);
        RETURN QUERY SELECT submitted.to_tier::text, 'APPROVED'::text, NULL::text;
    ELSE
        INSERT INTO verify.event(customer_id, kind, actor, request_key, from_tier, to_tier, reason)
            VALUES (p_customer, 'REJECTED', 'SIMULATED_VERIFIER', p_key, current_tier, submitted.to_tier, p_reason);
        RETURN QUERY SELECT current_tier, 'REJECTED'::text, p_reason;
    END IF;
END;
$$;

-- The signed-in customer's own tier, the fixtures for their next tier and their latest decision.
CREATE FUNCTION verify.status(digest bytea)
RETURNS TABLE(r_tier text, r_next text, r_fixtures jsonb, r_last_outcome text, r_last_reason text)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    WITH me AS MATERIALIZED (SELECT identity.session_actor(digest) AS id)
    SELECT t.tier, verify.next_tier(t.tier),
           coalesce((SELECT jsonb_agg(jsonb_build_object('code', f.code, 'label', f.label) ORDER BY f.code)
                     FROM verify.fixture f WHERE f.tier = verify.next_tier(t.tier)), '[]'::jsonb),
           (SELECT e.kind FROM verify.event e WHERE e.customer_id = t.customer_id AND e.kind <> 'CREATED'
            ORDER BY e.occurred_at DESC, e.id DESC LIMIT 1),
           (SELECT e.reason FROM verify.event e WHERE e.customer_id = t.customer_id AND e.kind <> 'CREATED'
            ORDER BY e.occurred_at DESC, e.id DESC LIMIT 1)
    FROM me JOIN verify.customer_tier t ON t.customer_id = me.id;
$$;

REVOKE ALL ON FUNCTION verify.submit(bytea, uuid, text, text), verify.record_decision(uuid, uuid, boolean, text),
    verify.status(bytea), verify.next_tier(text), verify.lagos_day_start(timestamptz) FROM PUBLIC;
GRANT USAGE ON SCHEMA verify TO zk_verify_customer, zk_verify_decider;
GRANT EXECUTE ON FUNCTION verify.submit(bytea, uuid, text, text), verify.status(bytea) TO zk_verify_customer;
GRANT EXECUTE ON FUNCTION verify.record_decision(uuid, uuid, boolean, text) TO zk_verify_decider;
