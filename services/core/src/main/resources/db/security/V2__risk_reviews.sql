-- M4: Shield becomes a risk assessment with holds. Every transfer gets a decision (ALLOW or REVIEW) with
-- its model score and the rules that fired. A REVIEW opens a case: the transfer is held (payments V6)
-- until a reviewer with SECURITY_REVIEW releases or rejects it with a fresh code, or the customer cancels.
-- Explanations (template or checked AI text) are cached on the case. Monthly insights are cached per day.
-- Older observation rows keep decision OBSERVED.

ALTER TABLE security.shield DROP CONSTRAINT shield_decision_check,
    ADD CONSTRAINT shield_decision_check CHECK (decision IN ('OBSERVED', 'ALLOW', 'REVIEW')),
    ADD COLUMN score real CHECK (score IS NULL OR score BETWEEN 0 AND 1),
    ADD COLUMN model_version text CHECK (model_version IS NULL OR model_version ~ '^[A-Za-z0-9._-]{1,60}$'),
    ADD COLUMN payment_id uuid;

ALTER TABLE security.event DROP CONSTRAINT event_kind_check,
    ADD CONSTRAINT event_kind_check CHECK (kind IN ('PIN_CREATED', 'PIN_CHANGED', 'PIN_RESET', 'PIN_FAILED',
        'PIN_WARNING', 'LOCKED', 'FROZEN', 'UNFROZEN', 'RECOVERY_REQUESTED', 'RECOVERY_APPROVED', 'RECOVERY_REJECTED',
        'PASSKEY_ADDED', 'PASSKEY_REMOVED', 'SESSION_REVOKED', 'SIGNED_OUT_EVERYWHERE', 'APPROVED', 'SHIELD_FLAG',
        'HELD_FOR_REVIEW', 'REVIEW_RELEASED', 'REVIEW_REJECTED', 'REVIEW_CANCELLED'));

CREATE TABLE security.review_case (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES identity.customer(id) ON DELETE RESTRICT,
    payment_id uuid NOT NULL UNIQUE,
    amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
    score real CHECK (score IS NULL OR score BETWEEN 0 AND 1),
    threshold real CHECK (threshold IS NULL OR threshold BETWEEN 0 AND 1),
    model_version text CHECK (model_version IS NULL OR model_version ~ '^[A-Za-z0-9._-]{1,60}$'),
    rules text[] NOT NULL CHECK (array_to_string(rules, ',') ~ '^[A-Z_,]*$'),
    reasons text[] NOT NULL CHECK (array_to_string(reasons, ',') ~ '^[a-z0-9_,]*$'),
    facts jsonb NOT NULL CHECK (jsonb_typeof(facts) = 'object'),
    status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RELEASED', 'REJECTED', 'CANCELLED')),
    decided_by uuid,  -- the staff principal; the audit row in staff.access_audit carries the same id
    decided_at timestamptz,
    customer_text text CHECK (customer_text IS NULL OR char_length(customer_text) BETWEEN 1 AND 600),
    customer_source text CHECK (customer_source IN ('MODEL', 'TEMPLATE')),
    staff_text text CHECK (staff_text IS NULL OR char_length(staff_text) BETWEEN 1 AND 600),
    staff_source text CHECK (staff_source IN ('MODEL', 'TEMPLATE')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK ((status = 'OPEN' AND decided_at IS NULL AND decided_by IS NULL)
        OR (status IN ('RELEASED', 'REJECTED') AND decided_at IS NOT NULL AND decided_by IS NOT NULL)
        OR (status = 'CANCELLED' AND decided_at IS NOT NULL AND decided_by IS NULL)),
    CHECK ((customer_text IS NULL) = (customer_source IS NULL) AND (staff_text IS NULL) = (staff_source IS NULL))
);
CREATE INDEX review_case_open ON security.review_case(created_at) WHERE status = 'OPEN';
CREATE INDEX review_case_customer ON security.review_case(customer_id, created_at DESC);

-- A case is decided once; its facts, score and rules never change; explanations are written once.
CREATE FUNCTION security.guard_review() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF TG_OP <> 'UPDATE'
       OR (NEW.id, NEW.customer_id, NEW.payment_id, NEW.amount_kobo, NEW.score, NEW.threshold, NEW.model_version,
           NEW.rules, NEW.reasons, NEW.facts, NEW.created_at)
          IS DISTINCT FROM (OLD.id, OLD.customer_id, OLD.payment_id, OLD.amount_kobo, OLD.score, OLD.threshold,
           OLD.model_version, OLD.rules, OLD.reasons, OLD.facts, OLD.created_at)
       OR (OLD.status <> 'OPEN' AND NEW.status IS DISTINCT FROM OLD.status)
       OR (OLD.customer_text IS NOT NULL AND NEW.customer_text IS DISTINCT FROM OLD.customer_text)
       OR (OLD.staff_text IS NOT NULL AND NEW.staff_text IS DISTINCT FROM OLD.staff_text) THEN
        RAISE EXCEPTION 'Review cases are append-only once decided' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER review_case_guard BEFORE UPDATE OR DELETE ON security.review_case
    FOR EACH ROW EXECUTE FUNCTION security.guard_review();
CREATE TRIGGER review_case_no_truncate BEFORE TRUNCATE ON security.review_case
    FOR EACH STATEMENT EXECUTE FUNCTION security.guard_review();

CREATE TABLE security.insight (
    customer_id uuid NOT NULL REFERENCES identity.customer(id) ON DELETE RESTRICT,
    month date NOT NULL CHECK (extract(day FROM month) = 1),
    day date NOT NULL,
    fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
    text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 600),
    source text NOT NULL CHECK (source IN ('MODEL', 'TEMPLATE')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (customer_id, month, day, fingerprint)
);

-- ---- customer side ------------------------------------------------------------------------------------

-- The facts the risk model and rules use, from the customer's earlier activity only (features.py).
CREATE FUNCTION security.risk_facts(digest bytea, p_intent uuid)
RETURNS TABLE(r_amount bigint, r_median bigint, r_prior integer, r_new_recipient boolean, r_new_device boolean,
              r_hour integer, r_last_hour integer, r_failures boolean, r_recovery boolean, r_age_days integer,
              r_target_hash text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
    i record;
    v_label text;
BEGIN
    SELECT x.source_account, x.target_account, x.amount_kobo INTO i
        FROM payments.intent x WHERE x.id = p_intent AND x.customer_id = v_actor;
    IF NOT FOUND THEN RAISE EXCEPTION 'Review not found' USING ERRCODE = 'ZKNFD'; END IF;
    SELECT label INTO v_label FROM security.session_label WHERE session_hash = digest;
    RETURN QUERY
    WITH earlier AS (
        SELECT p.amount_kobo, p.decided_at AS at, p.target_account FROM payments.payment p
        WHERE p.source_account = i.source_account AND p.state = 'POSTED'
          AND p.decided_at > clock_timestamp() - interval '90 days'
        UNION ALL
        SELECT h.amount_kobo, h.held_at, h.target_account FROM payments.transfer_hold h
        WHERE h.source_account = i.source_account AND h.state = 'HELD'
    )
    SELECT i.amount_kobo,
           coalesce((SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY amount_kobo) FROM earlier), 0)::bigint,
           (SELECT count(*)::integer FROM earlier),
           NOT EXISTS (SELECT 1 FROM payments.payment p WHERE p.source_account = i.source_account
                       AND p.target_account = i.target_account AND p.state = 'POSTED'),
           -- New device: this sign-in's label was never seen on another of the customer's sessions, and
           -- the customer has signed in before. A brand-new account's first device is not "new".
           v_label IS NOT NULL
             AND EXISTS (SELECT 1 FROM security.session_label l WHERE l.customer_id = v_actor AND l.session_hash <> digest)
             AND NOT EXISTS (SELECT 1 FROM security.session_label l WHERE l.customer_id = v_actor
                             AND l.session_hash <> digest AND l.label = v_label),
           extract(hour FROM clock_timestamp() AT TIME ZONE 'Africa/Lagos')::integer,
           (SELECT count(*)::integer FROM earlier WHERE at > clock_timestamp() - interval '1 hour'),
           EXISTS (SELECT 1 FROM security.attempt t WHERE t.customer_id = v_actor AND t.outcome = 'FAILED'
                   AND t.at > clock_timestamp() - interval '1 hour'),
           EXISTS (SELECT 1 FROM security.event e WHERE e.customer_id = v_actor
                   AND e.kind IN ('RECOVERY_APPROVED', 'PIN_RESET') AND e.at > clock_timestamp() - interval '1 day'),
           greatest(extract(day FROM clock_timestamp() - (SELECT c.created_at FROM identity.customer c WHERE c.id = v_actor)), 0)::integer,
           encode(sha256(convert_to(i.target_account::text, 'UTF8')), 'hex');
END;
$$;

-- One Shield record per assessed transfer, with its decision.
CREATE FUNCTION security.record_risk(digest bytea, p_amount bigint, p_target_hash text, p_score real,
                                     p_model text, p_decision text, p_reasons text[], p_payment uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
    v_id uuid;
BEGIN
    IF p_decision NOT IN ('ALLOW', 'REVIEW') THEN RAISE EXCEPTION 'Bad decision' USING ERRCODE = '22023'; END IF;
    INSERT INTO security.shield(customer_id, operation, amount_kobo, target_hash, session_hash, reasons, decision,
                                score, model_version, payment_id)
    VALUES (v_actor, 'TRANSFER', p_amount, p_target_hash, digest, coalesce(p_reasons, ARRAY[]::text[]), p_decision,
            p_score, p_model, p_payment)
    RETURNING id INTO v_id;
    RETURN v_id;
END;
$$;

-- Opens the case for a hold created in the same transaction, and tells the customer.
CREATE FUNCTION security.open_review(digest bytea, p_payment uuid, p_amount bigint, p_score real, p_threshold real,
                                     p_model text, p_rules text[], p_reasons text[], p_facts jsonb)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
    v_id uuid;
BEGIN
    INSERT INTO security.review_case(customer_id, payment_id, amount_kobo, score, threshold, model_version, rules,
                                     reasons, facts)
    VALUES (v_actor, p_payment, p_amount, p_score, p_threshold, p_model, p_rules, p_reasons, p_facts)
    RETURNING id INTO v_id;
    PERFORM security.note(v_actor, 'HELD_FOR_REVIEW', true, 'A transfer is waiting for a review.');
    RETURN v_id;
END;
$$;

CREATE FUNCTION security.my_reviews(digest bytea)
RETURNS TABLE(r_id uuid, r_payment uuid, r_status text, r_rules text[], r_reasons text[], r_facts jsonb,
              r_text text, r_source text, r_created timestamptz, r_decided timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT c.id, c.payment_id, c.status, c.rules, c.reasons, c.facts, c.customer_text, c.customer_source,
           c.created_at, c.decided_at
    FROM security.review_case c
    WHERE c.customer_id = security.actor(digest)
    ORDER BY c.created_at DESC LIMIT 50;
$$;

CREATE FUNCTION security.set_customer_text(digest bytea, p_case uuid, p_text text, p_source text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    UPDATE security.review_case SET customer_text = p_text, customer_source = p_source
    WHERE id = p_case AND customer_id = security.actor(digest) AND customer_text IS NULL;
$$;

-- The customer may cancel their own held transfer; the money becomes available again.
CREATE FUNCTION security.cancel_review(digest bytea, p_payment uuid, p_trace uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := security.actor(digest);
    c security.review_case%ROWTYPE;
BEGIN
    SELECT * INTO c FROM security.review_case WHERE payment_id = p_payment AND customer_id = v_actor FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'No such review' USING ERRCODE = 'ZKNFD'; END IF;
    IF c.status <> 'OPEN' THEN RAISE EXCEPTION 'Already decided' USING ERRCODE = 'ZKDON'; END IF;
    IF payments.settle_hold(p_payment, false, 'CANCELLED', p_trace) <> 'RELEASED' THEN
        RAISE EXCEPTION 'Hold already decided' USING ERRCODE = 'ZKDON';
    END IF;
    UPDATE security.review_case SET status = 'CANCELLED', decided_at = clock_timestamp() WHERE id = c.id;
    PERFORM security.note(v_actor, 'REVIEW_CANCELLED', true, 'You cancelled a held transfer. The money is available again.');
    RETURN 'CANCELLED';
END;
$$;

CREATE FUNCTION security.insight_get(digest bytea, p_month date, p_fingerprint text)
RETURNS TABLE(r_text text, r_source text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT i.text, i.source FROM security.insight i
    WHERE i.customer_id = security.actor(digest) AND i.month = p_month
      AND i.day = (clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date AND i.fingerprint = p_fingerprint;
$$;

CREATE FUNCTION security.insight_put(digest bytea, p_month date, p_fingerprint text, p_text text, p_source text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    INSERT INTO security.insight(customer_id, month, day, fingerprint, text, source)
    VALUES (security.actor(digest), p_month, (clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date, p_fingerprint,
            p_text, p_source)
    ON CONFLICT DO NOTHING;
$$;

-- ---- staff side ---------------------------------------------------------------------------------------

CREATE FUNCTION security.review_queue(staff_digest bytea)
RETURNS TABLE(r_id uuid, r_customer text, r_amount bigint, r_score real, r_threshold real, r_model text,
              r_rules text[], r_reasons text[], r_facts jsonb, r_text text, r_source text, r_created timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF staff.actor_with(staff_digest, 'SECURITY_REVIEW', false) IS NULL THEN
        RAISE EXCEPTION 'Not permitted' USING ERRCODE = 'ZKDNY';
    END IF;
    RETURN QUERY
        SELECT c.id, left(p.display_name, 1) || '••• · ' || left(p.username, 2) || '•••', c.amount_kobo,
               c.score, c.threshold, c.model_version, c.rules, c.reasons, c.facts, c.staff_text, c.staff_source,
               c.created_at
        FROM security.review_case c JOIN identity.customer_profile p ON p.customer_id = c.customer_id
        WHERE c.status = 'OPEN' ORDER BY c.created_at LIMIT 50;
END;
$$;

CREATE FUNCTION security.set_staff_text(staff_digest bytea, p_case uuid, p_text text, p_source text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF staff.actor_with(staff_digest, 'SECURITY_REVIEW', false) IS NULL THEN
        RAISE EXCEPTION 'Not permitted' USING ERRCODE = 'ZKDNY';
    END IF;
    UPDATE security.review_case SET staff_text = p_text, staff_source = p_source
    WHERE id = p_case AND staff_text IS NULL;
END;
$$;

-- Release posts the held transfer once; reject frees the money. Needs a fresh code (checked by Java through
-- staff.authorize before calling) and is audited. A reviewer can never review their own customer account:
-- staff and customer identities are separate, and staff have no customer session.
CREATE FUNCTION security.decide_review(staff_digest bytea, p_case uuid, p_release boolean, p_trace uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_staff uuid := staff.actor_with(staff_digest, 'SECURITY_REVIEW', true);
    c security.review_case%ROWTYPE;
    v_status text;
BEGIN
    IF v_staff IS NULL THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE = 'ZKDNY'; END IF;
    SELECT * INTO c FROM security.review_case WHERE id = p_case FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'No such review' USING ERRCODE = 'ZKNFD'; END IF;
    IF c.status <> 'OPEN' THEN RAISE EXCEPTION 'Already decided' USING ERRCODE = 'ZKDON'; END IF;
    PERFORM payments.settle_hold(c.payment_id, p_release, CASE WHEN p_release THEN 'APPROVED' ELSE 'REJECTED' END, p_trace);
    v_status := CASE WHEN p_release THEN 'RELEASED' ELSE 'REJECTED' END;
    UPDATE security.review_case SET status = v_status, decided_by = v_staff, decided_at = clock_timestamp()
        WHERE id = c.id;
    PERFORM security.note(c.customer_id, CASE WHEN p_release THEN 'REVIEW_RELEASED' ELSE 'REVIEW_REJECTED' END, true,
        CASE WHEN p_release THEN 'Your held transfer was checked and sent.'
             ELSE 'Your held transfer was not sent. The money is available again.' END);
    PERFORM staff.append_audit(v_staff, p_trace, 'DECIDE', 'SECURITY_REVIEW', 'RISK_REVIEW', 'SUCCEEDED',
        CASE WHEN p_release THEN 'RELEASED' ELSE 'REJECTED' END, p_case::text);
    RETURN v_status;
END;
$$;

-- Decisions and reasons over the last 30 days, for the Command overview of Shield.
CREATE FUNCTION security.risk_summary(staff_digest bytea)
RETURNS TABLE(r_decision text, r_count integer, r_open integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF staff.actor_with(staff_digest, 'SECURITY_REVIEW', false) IS NULL THEN
        RAISE EXCEPTION 'Not permitted' USING ERRCODE = 'ZKDNY';
    END IF;
    RETURN QUERY
        SELECT s.decision, count(*)::integer, (SELECT count(*)::integer FROM security.review_case WHERE status = 'OPEN')
        FROM security.shield s WHERE s.at > clock_timestamp() - interval '30 days' AND s.decision <> 'OBSERVED'
        GROUP BY s.decision;
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA security FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security.risk_facts(bytea, uuid), security.record_risk(bytea, bigint, text, real, text, text, text[], uuid),
    security.open_review(bytea, uuid, bigint, real, real, text, text[], text[], jsonb), security.my_reviews(bytea),
    security.set_customer_text(bytea, uuid, text, text), security.cancel_review(bytea, uuid, uuid),
    security.insight_get(bytea, date, text), security.insight_put(bytea, date, text, text, text) TO zk_security_app;
GRANT EXECUTE ON FUNCTION security.review_queue(bytea), security.set_staff_text(bytea, uuid, text, text),
    security.decide_review(bytea, uuid, boolean, uuid), security.risk_summary(bytea) TO zk_security_staff;
