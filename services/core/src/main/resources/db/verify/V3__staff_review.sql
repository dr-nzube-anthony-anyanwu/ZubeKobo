-- Phase F. Tier 3 decisions by Command reviewers. V1 and V2 stay as applied.
-- The decision names the staff principal. Customers can never reach this function.

ALTER TABLE verify.event ADD COLUMN decided_by uuid;
ALTER TABLE verify.event ADD CONSTRAINT staff_decision_named
    CHECK ((actor = 'STAFF') = (decided_by IS NOT NULL));

-- Tier 3 only, and only while the application waits in review. Idempotent per request key:
-- a repeated identical decision returns the first; a different one after a decision is refused.
CREATE FUNCTION verify.staff_decision(p_customer uuid, p_key uuid, p_approved boolean, p_reason text, p_staff uuid)
RETURNS TABLE(r_tier text, r_outcome text, r_reason text, r_replay boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    submitted record;
    decided record;
    current_tier text;
    wanted text := CASE WHEN p_approved THEN 'APPROVED' ELSE 'REJECTED' END;
BEGIN
    IF p_staff IS NULL OR p_approved IS NULL OR p_approved = (p_reason IS NOT NULL) THEN
        RAISE EXCEPTION 'Approval has no reason and rejection needs one' USING ERRCODE = 'ZKINV';
    END IF;
    PERFORM pg_advisory_xact_lock(7401, hashtext(p_customer::text));
    SELECT e.from_tier, e.to_tier INTO submitted FROM verify.event e
        WHERE e.customer_id = p_customer AND e.request_key = p_key AND e.kind = 'SUBMITTED'
          AND EXISTS (SELECT 1 FROM verify.event r WHERE r.customer_id = p_customer AND r.request_key = p_key
                      AND r.kind = 'IN_REVIEW');
    IF NOT FOUND THEN RAISE EXCEPTION 'No such review' USING ERRCODE = 'ZKNFD'; END IF;
    SELECT t.tier INTO STRICT current_tier FROM verify.customer_tier t WHERE t.customer_id = p_customer FOR UPDATE;

    SELECT e.kind, e.reason, e.decided_by INTO decided FROM verify.event e
        WHERE e.customer_id = p_customer AND e.request_key = p_key AND e.kind IN ('APPROVED','REJECTED');
    IF FOUND THEN
        IF decided.decided_by IS NOT DISTINCT FROM p_staff
           AND decided.kind = wanted
           AND decided.reason IS NOT DISTINCT FROM p_reason THEN
            RETURN QUERY SELECT current_tier, decided.kind, decided.reason, true;
            RETURN;
        END IF;
        RAISE EXCEPTION 'Already decided' USING ERRCODE = 'ZKDON';
    END IF;

    IF current_tier IS DISTINCT FROM submitted.from_tier THEN
        INSERT INTO verify.event(customer_id, kind, actor, request_key, from_tier, to_tier, reason, decided_by)
            VALUES (p_customer, 'REJECTED', 'STAFF', p_key, current_tier, submitted.to_tier, 'STALE_APPLICATION',
                    p_staff);
        RETURN QUERY SELECT current_tier, 'REJECTED'::text, 'STALE_APPLICATION'::text, false;
        RETURN;
    END IF;

    IF p_approved THEN
        UPDATE verify.customer_tier t SET tier = submitted.to_tier, version = t.version + 1,
               changed_at = clock_timestamp()
            WHERE t.customer_id = p_customer;
        INSERT INTO verify.event(customer_id, kind, actor, request_key, from_tier, to_tier, decided_by)
            VALUES (p_customer, 'APPROVED', 'STAFF', p_key, current_tier, submitted.to_tier, p_staff);
        RETURN QUERY SELECT submitted.to_tier::text, 'APPROVED'::text, NULL::text, false;
    ELSE
        INSERT INTO verify.event(customer_id, kind, actor, request_key, from_tier, to_tier, reason, decided_by)
            VALUES (p_customer, 'REJECTED', 'STAFF', p_key, current_tier, submitted.to_tier, p_reason, p_staff);
        RETURN QUERY SELECT current_tier, 'REJECTED'::text, p_reason, false;
    END IF;
END;
$$;
REVOKE ALL ON FUNCTION verify.staff_decision(uuid, uuid, boolean, text, uuid) FROM PUBLIC;
