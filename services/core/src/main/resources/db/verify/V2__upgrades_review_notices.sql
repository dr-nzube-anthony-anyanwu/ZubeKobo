-- Phase C. Forward changes only: V1 stays as applied. Synthetic fixtures, no images or documents.

ALTER TABLE verify.fixture ADD COLUMN kind text NOT NULL DEFAULT 'IDENTITY'
    CHECK (kind IN ('IDENTITY','SELFIE','ADDRESS','BILL'));
INSERT INTO verify.fixture(code, tier, label, kind) VALUES
    ('DEMO-SELFIE-00', 'TIER_2', 'On-device camera · nothing leaves your device', 'SELFIE'),
    ('DEMO-SELFIE-01', 'TIER_2', 'Sample selfie A · clear', 'SELFIE'),
    ('DEMO-SELFIE-02', 'TIER_2', 'Sample selfie B · too dark', 'SELFIE'),
    ('DEMO-ADDR-01', 'TIER_3', '12 Sample Close, Example Estate, Lagos (fictional)', 'ADDRESS'),
    ('DEMO-ADDR-02', 'TIER_3', '7 Fiction Avenue, Demo Layout, Enugu (fictional)', 'ADDRESS'),
    ('DEMO-BILL-01', 'TIER_3', 'Sample electricity bill · 12 Sample Close · this month', 'BILL'),
    ('DEMO-BILL-02', 'TIER_3', 'Sample electricity bill · 12 Sample Close · five months old', 'BILL'),
    ('DEMO-BILL-03', 'TIER_3', 'Sample electricity bill · 7 Fiction Avenue · this month', 'BILL');

-- Tier 3 needs two fixtures: an address and a bill. Applications to Tier 3 wait IN_REVIEW.
ALTER TABLE verify.event ADD COLUMN extra_fixture text REFERENCES verify.fixture(code);
ALTER TABLE verify.event DROP CONSTRAINT event_kind_check;
ALTER TABLE verify.event ADD CONSTRAINT event_kind_check
    CHECK (kind IN ('CREATED','SUBMITTED','IN_REVIEW','APPROVED','REJECTED'));
CREATE UNIQUE INDEX one_review ON verify.event(customer_id, request_key) WHERE kind = 'IN_REVIEW';

-- One notice per decision until the customer dismisses it. The P6 inbox replaces this later.
CREATE TABLE verify.notice (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES verify.customer_tier(customer_id) ON DELETE RESTRICT,
    request_key uuid NOT NULL,
    outcome text NOT NULL CHECK (outcome IN ('APPROVED','REJECTED')),
    tier text NOT NULL CHECK (tier IN ('UNVERIFIED','TIER_1','TIER_2','TIER_3')),
    reason text CHECK (reason IS NULL OR reason ~ '^[A-Z_]{3,40}$'),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    read_at timestamptz,
    UNIQUE (customer_id, request_key)
);
CREATE INDEX unread_notices ON verify.notice(customer_id, created_at) WHERE read_at IS NULL;

CREATE FUNCTION verify.notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    INSERT INTO verify.notice(customer_id, request_key, outcome, tier, reason)
        VALUES (NEW.customer_id, NEW.request_key, NEW.kind,
                CASE WHEN NEW.kind = 'APPROVED' THEN NEW.to_tier ELSE NEW.from_tier END, NEW.reason);
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION verify.notify() FROM PUBLIC;
CREATE TRIGGER decision_notice AFTER INSERT ON verify.event
    FOR EACH ROW WHEN (NEW.kind IN ('APPROVED','REJECTED')) EXECUTE FUNCTION verify.notify();

-- Submission for every tier. Same locking, replay and limits as V1 submit, plus fixture kinds per tier.
CREATE FUNCTION verify.submit2(digest bytea, p_key uuid, p_target text, p_fixture text, p_extra text)
RETURNS TABLE(r_customer uuid, r_outcome text, r_reason text, r_tier text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid;
    current_tier text;
    prior record;
    decided record;
    today integer;
    main_kind text;
    extra_kind text;
BEGIN
    v_actor := identity.session_actor(digest);
    IF v_actor IS NULL THEN RAISE EXCEPTION 'Not signed in' USING ERRCODE = 'ZKAUT'; END IF;
    PERFORM pg_advisory_xact_lock(7401, hashtext(v_actor::text));
    SELECT t.tier INTO STRICT current_tier FROM verify.customer_tier t WHERE t.customer_id = v_actor;

    SELECT e.to_tier, e.fixture, e.extra_fixture INTO prior FROM verify.event e
        WHERE e.customer_id = v_actor AND e.request_key = p_key AND e.kind = 'SUBMITTED';
    IF FOUND THEN
        IF prior.to_tier IS DISTINCT FROM p_target OR prior.fixture IS DISTINCT FROM p_fixture
           OR prior.extra_fixture IS DISTINCT FROM p_extra THEN
            RAISE EXCEPTION 'Request key reused with different details' USING ERRCODE = 'ZKCON';
        END IF;
        SELECT e.kind, e.reason INTO decided FROM verify.event e
            WHERE e.customer_id = v_actor AND e.request_key = p_key AND e.kind IN ('APPROVED','REJECTED');
        IF FOUND THEN
            RETURN QUERY SELECT v_actor, decided.kind, decided.reason, current_tier;
        ELSIF EXISTS (SELECT 1 FROM verify.event e WHERE e.customer_id = v_actor AND e.request_key = p_key
                      AND e.kind = 'IN_REVIEW') THEN
            RETURN QUERY SELECT v_actor, 'IN_REVIEW'::text, NULL::text, current_tier;
        ELSE
            RETURN QUERY SELECT v_actor, 'SUBMITTED'::text, NULL::text, current_tier;
        END IF;
        RETURN;
    END IF;

    IF verify.next_tier(current_tier) IS DISTINCT FROM p_target THEN
        RAISE EXCEPTION 'Only the next tier can be requested' USING ERRCODE = 'ZKINV';
    END IF;
    SELECT f.kind INTO main_kind FROM verify.fixture f WHERE f.code = p_fixture AND f.tier = p_target;
    SELECT f.kind INTO extra_kind FROM verify.fixture f WHERE f.code = p_extra AND f.tier = p_target;
    -- coalesce: an unknown fixture gives NULL, and NOT (NULL) would wrongly let it through.
    IF NOT coalesce((p_target = 'TIER_1' AND main_kind = 'IDENTITY' AND p_extra IS NULL)
                 OR (p_target = 'TIER_2' AND main_kind = 'SELFIE' AND p_extra IS NULL)
                 OR (p_target = 'TIER_3' AND main_kind = 'ADDRESS' AND extra_kind = 'BILL'), false) THEN
        RAISE EXCEPTION 'Fixtures do not match this tier' USING ERRCODE = 'ZKINV';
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

    INSERT INTO verify.event(customer_id, kind, actor, request_key, from_tier, to_tier, fixture, extra_fixture)
        VALUES (v_actor, 'SUBMITTED', 'CUSTOMER', p_key, current_tier, p_target, p_fixture, p_extra);
    IF p_target = 'TIER_3' THEN
        INSERT INTO verify.event(customer_id, kind, actor, request_key, from_tier, to_tier)
            VALUES (v_actor, 'IN_REVIEW', 'SYSTEM', p_key, current_tier, p_target);
        RETURN QUERY SELECT v_actor, 'IN_REVIEW'::text, NULL::text, current_tier;
    ELSE
        RETURN QUERY SELECT v_actor, 'SUBMITTED'::text, NULL::text, current_tier;
    END IF;
END;
$$;

-- Decider only: applications that have waited in review at least min_age.
CREATE FUNCTION verify.pending_reviews(min_age interval, max_rows integer)
RETURNS TABLE(r_customer uuid, r_key uuid, r_fixture text, r_extra text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT s.customer_id, s.request_key, s.fixture, s.extra_fixture
    FROM verify.event r
    JOIN verify.event s ON s.customer_id = r.customer_id AND s.request_key = r.request_key AND s.kind = 'SUBMITTED'
    WHERE r.kind = 'IN_REVIEW' AND r.occurred_at <= clock_timestamp() - min_age
      AND NOT EXISTS (SELECT 1 FROM verify.event d WHERE d.customer_id = r.customer_id
                      AND d.request_key = r.request_key AND d.kind IN ('APPROVED','REJECTED'))
    ORDER BY r.occurred_at
    LIMIT least(greatest(max_rows, 1), 50);
$$;

-- The customer's own history with readable fixture labels, newest first.
CREATE FUNCTION verify.history(digest bytea)
RETURNS TABLE(r_kind text, r_from text, r_to text, r_fixture text, r_extra text, r_reason text, r_actor text,
              r_at timestamptz)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT e.kind, e.from_tier, e.to_tier, f.label, x.label, e.reason, e.actor, e.occurred_at
    FROM verify.event e
    LEFT JOIN verify.fixture f ON f.code = e.fixture
    LEFT JOIN verify.fixture x ON x.code = e.extra_fixture
    WHERE e.customer_id = identity.session_actor(digest)
    ORDER BY e.occurred_at DESC, e.id DESC
    LIMIT 50;
$$;

-- Dismiss one of the caller's own notices. Returns false for anyone else's.
CREATE FUNCTION verify.read_notice(digest bytea, p_notice uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := identity.session_actor(digest);
BEGIN
    IF v_actor IS NULL THEN RAISE EXCEPTION 'Not signed in' USING ERRCODE = 'ZKAUT'; END IF;
    UPDATE verify.notice n SET read_at = coalesce(n.read_at, clock_timestamp())
        WHERE n.id = p_notice AND n.customer_id = v_actor;
    RETURN FOUND;
END;
$$;

-- Status gains the open application and unread notices. The return type changes, so replace it.
DROP FUNCTION verify.status(bytea);
CREATE FUNCTION verify.status(digest bytea)
RETURNS TABLE(r_tier text, r_next text, r_fixtures jsonb, r_open text, r_last_outcome text, r_last_reason text,
              r_notices jsonb)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    WITH me AS MATERIALIZED (SELECT identity.session_actor(digest) AS id),
         latest AS (
             SELECT e.kind, e.reason, e.request_key FROM me JOIN verify.event e ON e.customer_id = me.id
             WHERE e.kind <> 'CREATED' ORDER BY e.occurred_at DESC, e.id DESC LIMIT 1)
    SELECT t.tier, verify.next_tier(t.tier),
           coalesce((SELECT jsonb_agg(jsonb_build_object('code', f.code, 'label', f.label, 'kind', f.kind)
                                      ORDER BY f.kind DESC, f.code)
                     FROM verify.fixture f WHERE f.tier = verify.next_tier(t.tier)), '[]'::jsonb),
           (SELECT CASE WHEN l.kind IN ('SUBMITTED','IN_REVIEW') THEN l.kind END FROM latest l),
           (SELECT l.kind FROM latest l),
           (SELECT l.reason FROM latest l),
           coalesce((SELECT jsonb_agg(jsonb_build_object('id', n.id, 'outcome', n.outcome, 'tier', n.tier,
                                                         'reason', n.reason, 'at', n.created_at)
                                      ORDER BY n.created_at DESC)
                     FROM verify.notice n WHERE n.customer_id = t.customer_id AND n.read_at IS NULL), '[]'::jsonb)
    FROM me JOIN verify.customer_tier t ON t.customer_id = me.id;
$$;

REVOKE ALL ON FUNCTION verify.submit2(bytea, uuid, text, text, text), verify.pending_reviews(interval, integer),
    verify.history(bytea), verify.read_notice(bytea, uuid), verify.status(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION verify.submit2(bytea, uuid, text, text, text), verify.history(bytea),
    verify.read_notice(bytea, uuid), verify.status(bytea) TO zk_verify_customer;
GRANT EXECUTE ON FUNCTION verify.pending_reviews(interval, integer) TO zk_verify_decider;
