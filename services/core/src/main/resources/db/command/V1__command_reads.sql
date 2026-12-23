-- Phase F. Read-only Command views and the Tier 3 review decision. Run as zk_command_owner.
-- Every function re-checks the staff session and permission itself. Customers appear masked.
-- Counting contract: one row per business event, so a retried request counts once; holds are not
-- spending; staff, tests and the public demo live elsewhere and are never counted here.

CREATE FUNCTION command.mask(p_username text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
    SELECT left(p_username, 2) || '***';
$$;

CREATE FUNCTION command.require(digest bytea, p_permission text, p_fresh boolean) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := staff.actor_with(digest, p_permission, p_fresh);
BEGIN
    IF v_actor IS NULL THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE = 'ZKDNY'; END IF;
    RETURN v_actor;
END;
$$;

-- Totals for [p_from, p_to). The caller computes Africa/Lagos calendar boundaries.
CREATE FUNCTION command.overview(digest bytea, p_from timestamptz, p_to timestamptz) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    PERFORM command.require(digest, 'OVERVIEW_READ', false);
    IF p_from IS NULL OR p_to IS NULL OR p_from >= p_to OR p_to - p_from > interval '32 days' THEN
        RAISE EXCEPTION 'Range not valid' USING ERRCODE = 'ZKINV';
    END IF;
    RETURN jsonb_build_object(
        'customers', jsonb_build_object(
            'total', (SELECT count(*) FROM identity.customer_profile),
            'joined', (SELECT count(*) FROM identity.customer c JOIN identity.customer_profile p ON p.customer_id = c.id
                       WHERE c.created_at >= p_from AND c.created_at < p_to),
            -- Active: at least one transfer, bill, savings or loan movement in the range.
            'active', (SELECT count(DISTINCT a.customer_id) FROM (
                           SELECT x.customer_id FROM payments.payment x WHERE x.decided_at >= p_from AND x.decided_at < p_to
                           UNION ALL SELECT b.customer_id FROM payments.bill b
                               WHERE b.created_at >= p_from AND b.created_at < p_to
                           UNION ALL SELECT m.customer_id FROM payments.movement m
                               WHERE m.created_at >= p_from AND m.created_at < p_to) a)),
        'verification', jsonb_build_object(
            'byTier', (SELECT jsonb_object_agg(t.tier, t.n) FROM (
                           SELECT v.tier, count(*) AS n FROM (VALUES ('UNVERIFIED'),('TIER_1'),('TIER_2'),('TIER_3')) v(tier)
                           LEFT JOIN verify.customer_tier c ON c.tier = v.tier GROUP BY v.tier) t),
            'inReview', (SELECT count(*) FROM verify.event r WHERE r.kind = 'IN_REVIEW'
                         AND NOT EXISTS (SELECT 1 FROM verify.event d WHERE d.customer_id = r.customer_id
                                         AND d.request_key = r.request_key AND d.kind IN ('APPROVED','REJECTED'))),
            'approved', (SELECT count(*) FROM verify.event e WHERE e.kind = 'APPROVED'
                         AND e.occurred_at >= p_from AND e.occurred_at < p_to),
            'rejected', (SELECT count(*) FROM verify.event e WHERE e.kind = 'REJECTED'
                         AND e.occurred_at >= p_from AND e.occurred_at < p_to)),
        'transfers', (SELECT jsonb_build_object(
                'posted', count(*) FILTER (WHERE p.state = 'POSTED'),
                'postedKobo', coalesce(sum(p.amount_kobo) FILTER (WHERE p.state = 'POSTED'), 0),
                'declined', count(*) FILTER (WHERE p.state = 'DECLINED'))
            FROM payments.payment p WHERE p.decided_at >= p_from AND p.decided_at < p_to),
        'bills', jsonb_build_object(
            'settled', (SELECT count(*) FROM payments.bill b WHERE b.state = 'POSTED'
                        AND b.settled_at >= p_from AND b.settled_at < p_to),
            'settledKobo', (SELECT coalesce(sum(b.amount_kobo), 0) FROM payments.bill b WHERE b.state = 'POSTED'
                            AND b.settled_at >= p_from AND b.settled_at < p_to),
            'failed', (SELECT count(*) FROM payments.bill b WHERE b.state IN ('RELEASED','DECLINED')
                       AND coalesce(b.settled_at, b.created_at) >= p_from AND coalesce(b.settled_at, b.created_at) < p_to),
            'pendingNow', (SELECT count(*) FROM payments.bill b WHERE b.hold = 'ACTIVE'),
            'heldKoboNow', (SELECT coalesce(sum(b.amount_kobo), 0) FROM payments.bill b WHERE b.hold = 'ACTIVE')),
        'savings', jsonb_build_object(
            'openGoalsNow', (SELECT count(*) FROM payments.savings_goal g WHERE g.status = 'OPEN'),
            'depositedKobo', (SELECT coalesce(sum(m.amount_kobo), 0) FROM payments.movement m
                              WHERE m.kind = 'SAVINGS_DEPOSIT' AND m.created_at >= p_from AND m.created_at < p_to),
            'withdrawnKobo', (SELECT coalesce(sum(m.amount_kobo), 0) FROM payments.movement m
                              WHERE m.kind = 'SAVINGS_WITHDRAWAL' AND m.created_at >= p_from AND m.created_at < p_to)),
        'loans', jsonb_build_object(
            'activeNow', (SELECT count(*) FROM payments.loan l WHERE l.status = 'ACTIVE'),
            'outstandingKoboNow', (SELECT coalesce(sum(i.amount_kobo - i.paid_kobo), 0) FROM payments.loan_installment i
                                   JOIN payments.loan l ON l.id = i.loan_id WHERE l.status = 'ACTIVE'),
            'disbursedKobo', (SELECT coalesce(sum(m.amount_kobo), 0) FROM payments.movement m
                              WHERE m.kind = 'LOAN_DISBURSEMENT' AND m.created_at >= p_from AND m.created_at < p_to),
            'repaidKobo', (SELECT coalesce(sum(m.amount_kobo), 0) FROM payments.movement m
                           WHERE m.kind = 'LOAN_REPAYMENT' AND m.created_at >= p_from AND m.created_at < p_to)),
        -- Every journal must sum to zero. Any other number is a ledger fault to investigate.
        'ledgerIssuesNow', (SELECT count(*) FROM (
                SELECT payment_id FROM payments.entry GROUP BY payment_id HAVING sum(delta_kobo) <> 0
                UNION ALL SELECT bill_id FROM payments.bill_entry GROUP BY bill_id HAVING sum(delta_kobo) <> 0
                UNION ALL SELECT movement_id FROM payments.movement_entry GROUP BY movement_id HAVING sum(delta_kobo) <> 0
            ) faults));
END;
$$;

-- Latest business events, newest first, with customers masked. Before p_before when given.
CREATE FUNCTION command.activity(digest bytea, p_before timestamptz, p_limit integer)
RETURNS TABLE(r_at timestamptz, r_kind text, r_customer text, r_amount_kobo bigint, r_detail text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    PERFORM command.require(digest, 'OVERVIEW_READ', false);
    RETURN QUERY
    SELECT a.at, a.kind, command.mask(p.username), a.amount, a.detail
    FROM (
        SELECT c.created_at AS at, 'CUSTOMER_JOINED'::text AS kind, c.id AS customer, NULL::bigint AS amount,
               NULL::text AS detail FROM identity.customer c
        UNION ALL SELECT x.decided_at, 'TRANSFER_' || x.state, x.customer_id, x.amount_kobo, NULL FROM payments.payment x
        UNION ALL SELECT coalesce(b.settled_at, b.created_at), 'BILL_' || b.state, b.customer_id, b.amount_kobo, NULL
                  FROM payments.bill b
        UNION ALL SELECT m.created_at, m.kind, m.customer_id, m.amount_kobo, NULL FROM payments.movement m
        UNION ALL SELECT e.occurred_at, 'VERIFY_' || e.kind, e.customer_id, NULL, e.to_tier || coalesce(' ' || e.reason, '')
                  FROM verify.event e WHERE e.kind IN ('IN_REVIEW','APPROVED','REJECTED')
    ) a JOIN identity.customer_profile p ON p.customer_id = a.customer
    WHERE p_before IS NULL OR a.at < p_before
    ORDER BY a.at DESC
    LIMIT least(greatest(coalesce(p_limit, 20), 1), 50);
END;
$$;

-- Tier 3 applications waiting for a reviewer, oldest first. Synthetic fixture labels only.
CREATE FUNCTION command.review_queue(digest bytea)
RETURNS TABLE(r_key uuid, r_customer text, r_from text, r_to text, r_fixture text, r_fixture_label text,
              r_extra text, r_extra_label text, r_waiting_since timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    PERFORM command.require(digest, 'VERIFY_REVIEW', false);
    RETURN QUERY
    SELECT s.request_key, command.mask(p.username), s.from_tier, s.to_tier, s.fixture, f.label,
           s.extra_fixture, x.label, r.occurred_at
    FROM verify.event r
    JOIN verify.event s ON s.customer_id = r.customer_id AND s.request_key = r.request_key AND s.kind = 'SUBMITTED'
    JOIN identity.customer_profile p ON p.customer_id = r.customer_id
    LEFT JOIN verify.fixture f ON f.code = s.fixture
    LEFT JOIN verify.fixture x ON x.code = s.extra_fixture
    WHERE r.kind = 'IN_REVIEW'
      AND NOT EXISTS (SELECT 1 FROM verify.event d WHERE d.customer_id = r.customer_id
                      AND d.request_key = r.request_key AND d.kind IN ('APPROVED','REJECTED'))
    ORDER BY r.occurred_at
    LIMIT 50;
END;
$$;

-- A reviewer's decision. Needs VERIFY_REVIEW and an authenticator code within the last five minutes.
CREATE FUNCTION command.decide_review(digest bytea, p_key uuid, p_approved boolean, p_reason text, p_trace uuid)
RETURNS TABLE(r_tier text, r_outcome text, r_reason text, r_replay boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := command.require(digest, 'VERIFY_REVIEW', true);
    v_customer uuid;
    v_matches integer;
    result record;
BEGIN
    IF p_approved IS NULL OR (NOT p_approved AND coalesce(p_reason, '') NOT IN
                              ('ADDRESS_MISMATCH','STALE_DOCUMENT','UNREADABLE_DOCUMENT'))
       OR (p_approved AND p_reason IS NOT NULL) THEN
        RAISE EXCEPTION 'Decision not valid' USING ERRCODE = 'ZKINV';
    END IF;
    SELECT count(*), min(r.customer_id::text)::uuid INTO v_matches, v_customer FROM verify.event r
        WHERE r.request_key = p_key AND r.kind = 'IN_REVIEW';
    IF v_matches = 0 THEN RAISE EXCEPTION 'No such review' USING ERRCODE = 'ZKNFD'; END IF;
    IF v_matches > 1 THEN RAISE EXCEPTION 'Ambiguous review' USING ERRCODE = 'ZKCON'; END IF;
    SELECT * INTO STRICT result FROM verify.staff_decision(v_customer, p_key, p_approved, p_reason, v_actor);
    IF NOT result.r_replay THEN
        PERFORM staff.append_audit(v_actor, p_trace, 'DECIDE', 'VERIFY_REVIEW', 'TIER3_REVIEW', 'SUCCEEDED',
                                   coalesce(result.r_reason, result.r_outcome), p_key::text);
    END IF;
    RETURN QUERY SELECT result.r_tier, result.r_outcome, result.r_reason, result.r_replay;
END;
$$;

-- Redacted staff audit, newest first. Subjects are shortened.
CREATE FUNCTION command.audit_feed(digest bytea, p_before timestamptz, p_limit integer)
RETURNS TABLE(r_at timestamptz, r_staff text, r_operation text, r_permission text, r_target text, r_outcome text,
              r_reason text, r_subject text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    PERFORM command.require(digest, 'AUDIT_READ', false);
    RETURN QUERY
    SELECT a.occurred_at, coalesce(c.username, 'pending'), a.operation, a.permission, a.target, a.outcome, a.reason,
           CASE WHEN a.subject IS NULL THEN NULL ELSE left(a.subject, 8) || '…' END
    FROM staff.access_audit a LEFT JOIN staff.credential c ON c.actor_id = a.actor_id
    WHERE p_before IS NULL OR a.occurred_at < p_before
    ORDER BY a.occurred_at DESC, a.id DESC
    LIMIT least(greatest(coalesce(p_limit, 50), 1), 100);
END;
$$;

REVOKE ALL ON FUNCTION command.mask(text), command.require(bytea, text, boolean),
    command.overview(bytea, timestamptz, timestamptz), command.activity(bytea, timestamptz, integer),
    command.review_queue(bytea), command.decide_review(bytea, uuid, boolean, text, uuid),
    command.audit_feed(bytea, timestamptz, integer) FROM PUBLIC;
GRANT USAGE ON SCHEMA command TO zk_command_staff;
GRANT EXECUTE ON FUNCTION command.overview(bytea, timestamptz, timestamptz),
    command.activity(bytea, timestamptz, integer), command.review_queue(bytea),
    command.decide_review(bytea, uuid, boolean, text, uuid), command.audit_feed(bytea, timestamptz, integer)
    TO zk_command_staff;
