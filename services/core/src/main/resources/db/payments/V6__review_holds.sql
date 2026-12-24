-- M4: a transfer held for a risk review. Nothing existing changes shape: payments.payment, its entries and
-- its checks stay exactly as they are. A held transfer is a reservation (like a bill hold) recorded here;
-- the money stays in the customer's account but stops being available. When a reviewer releases it, the
-- normal payment row and its two entries are written once, with the original claim, so the existing
-- evidence and balance checks apply unchanged. A rejection or the customer's cancellation frees the money.

CREATE TABLE payments.transfer_hold (
    payment_id uuid PRIMARY KEY,
    customer_id uuid NOT NULL,
    request_key uuid NOT NULL,
    intent_id uuid NOT NULL UNIQUE REFERENCES payments.intent(id) ON DELETE RESTRICT,
    ledger_id uuid NOT NULL,
    source_account uuid NOT NULL,
    target_account uuid NOT NULL,
    amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
    tier text NOT NULL CHECK (tier IN ('UNVERIFIED','TIER_1','TIER_2','TIER_3')),
    policy_version integer NOT NULL CHECK (policy_version >= 1),
    state text NOT NULL DEFAULT 'HELD' CHECK (state IN ('HELD','POSTED','RELEASED')),
    outcome text CHECK (outcome IN ('APPROVED','REJECTED','CANCELLED')),
    held_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    decided_at timestamptz,
    CHECK ((state = 'HELD' AND outcome IS NULL AND decided_at IS NULL)
        OR (state = 'POSTED' AND outcome = 'APPROVED' AND decided_at IS NOT NULL)
        OR (state = 'RELEASED' AND outcome IN ('REJECTED','CANCELLED') AND decided_at IS NOT NULL)),
    FOREIGN KEY (customer_id, request_key) REFERENCES payments.claim(customer_id, request_key) ON DELETE RESTRICT,
    FOREIGN KEY (ledger_id, source_account) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (ledger_id, target_account) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT
);
CREATE INDEX transfer_hold_active ON payments.transfer_hold(source_account) WHERE state = 'HELD';
REVOKE ALL ON payments.transfer_hold FROM PUBLIC;

-- A hold may only move forward once: HELD to POSTED or RELEASED. Nobody, not even the owner, edits a
-- decided hold or deletes one.
CREATE FUNCTION payments.guard_hold() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF TG_OP = 'DELETE' OR OLD.state <> 'HELD' OR NEW.state = 'HELD'
       OR (NEW.payment_id, NEW.customer_id, NEW.request_key, NEW.intent_id, NEW.ledger_id, NEW.source_account,
           NEW.target_account, NEW.amount_kobo, NEW.tier, NEW.policy_version, NEW.held_at)
          IS DISTINCT FROM (OLD.payment_id, OLD.customer_id, OLD.request_key, OLD.intent_id, OLD.ledger_id,
           OLD.source_account, OLD.target_account, OLD.amount_kobo, OLD.tier, OLD.policy_version, OLD.held_at) THEN
        RAISE EXCEPTION 'A hold changes once, from held to decided' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER transfer_hold_guard BEFORE UPDATE OR DELETE ON payments.transfer_hold
    FOR EACH ROW EXECUTE FUNCTION payments.guard_hold();
CREATE TRIGGER transfer_hold_no_truncate BEFORE TRUNCATE ON payments.transfer_hold
    FOR EACH STATEMENT EXECUTE FUNCTION payments.guard_hold();

-- Held transfers count as money on hold: no longer available, and part of today's allowance, exactly
-- like a pending bill. Every caller (transfer and bill confirmation, savings, the dashboard) uses this.
CREATE OR REPLACE FUNCTION payments.active_holds(p_account uuid) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    SELECT (SELECT coalesce(sum(b.amount_kobo), 0) FROM payments.bill b
            WHERE b.account_id = p_account AND b.hold = 'ACTIVE')
         + (SELECT coalesce(sum(h.amount_kobo), 0) FROM payments.transfer_hold h
            WHERE h.source_account = p_account AND h.state = 'HELD');
$$;

-- Called by Java inside the confirmation transaction, after the claim, the locks and the limit and funds
-- checks have passed, when the risk policy asks for a review. Records the reservation instead of posting.
CREATE FUNCTION payments.hold_transfer(digest bytea, p_intent uuid, p_key uuid, p_tier text, p_policy integer)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    c record;
    i record;
BEGIN
    SELECT x.payment_id, x.intent_id INTO c FROM payments.claim x
        WHERE x.customer_id = v_actor AND x.request_key = p_key AND x.intent_id = p_intent;
    IF NOT FOUND THEN RAISE EXCEPTION 'No claim for this review' USING ERRCODE = 'ZKNFD'; END IF;
    SELECT x.ledger_id, x.source_account, x.target_account, x.amount_kobo INTO STRICT i
        FROM payments.intent x WHERE x.id = p_intent AND x.customer_id = v_actor;
    IF EXISTS (SELECT 1 FROM payments.payment p WHERE p.id = c.payment_id) THEN
        RAISE EXCEPTION 'Already decided' USING ERRCODE = 'ZKDON';
    END IF;
    IF payments.posted_balance(i.ledger_id, i.source_account) - payments.active_holds(i.source_account)
       < i.amount_kobo THEN
        RAISE EXCEPTION 'Funds are no longer available' USING ERRCODE = '23514';
    END IF;
    INSERT INTO payments.transfer_hold(payment_id, customer_id, request_key, intent_id, ledger_id, source_account,
        target_account, amount_kobo, tier, policy_version)
    VALUES (c.payment_id, v_actor, p_key, p_intent, i.ledger_id, i.source_account, i.target_account,
        i.amount_kobo, p_tier, p_policy);
    RETURN c.payment_id;
END;
$$;

-- The held transfer for a request key, so a retry of the same confirmation answers "held" again. The same
-- key with another review is a conflict, exactly as for posted transfers.
CREATE FUNCTION payments.hold_for_key(digest bytea, p_key uuid, p_intent uuid)
RETURNS TABLE(r_payment uuid, r_state text, r_outcome text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    h payments.transfer_hold%ROWTYPE;
BEGIN
    SELECT * INTO h FROM payments.transfer_hold x
        WHERE x.customer_id = payments.signed_in(digest) AND x.request_key = p_key;
    IF NOT FOUND THEN RETURN; END IF;
    IF h.intent_id <> p_intent THEN
        RAISE EXCEPTION 'Key already used for another review' USING ERRCODE = 'ZKCON';
    END IF;
    RETURN QUERY SELECT h.payment_id, h.state, h.outcome;
END;
$$;

-- The caller's own held and decided holds, newest first, with the recipient's name and masked number.
CREATE FUNCTION payments.holds(digest bytea)
RETURNS TABLE(r_payment uuid, r_amount bigint, r_state text, r_outcome text, r_counterparty text,
              r_number text, r_held timestamptz, r_decided timestamptz, r_reference text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT h.payment_id, h.amount_kobo, h.state, h.outcome, pr.display_name,
           payments.masked_number(h.ledger_id, h.target_account), h.held_at, h.decided_at, p.reference
    FROM payments.transfer_hold h
    JOIN finance.wallet w ON (w.ledger_id, w.account_id) = (h.ledger_id, h.target_account)
    JOIN finance.wallet_owner o ON (o.ledger_id, o.id) = (w.ledger_id, w.owner_id)
    JOIN identity.customer_profile pr ON pr.customer_id = o.customer_id
    LEFT JOIN payments.payment p ON p.id = h.payment_id
    WHERE h.customer_id = payments.signed_in(digest)
    ORDER BY h.held_at DESC
    LIMIT 50;
$$;

-- Decides a hold exactly once. Only the security schema's review and cancellation functions may call it
-- (granted to zk_security_owner by infra/review-grants.sql); they check the reviewer or the customer.
-- Approval writes the ordinary payment row, its audit and outbox rows and the two entries with the
-- original claim. The hold is marked first, so the reserved money is exactly the money being posted.
CREATE FUNCTION payments.settle_hold(p_payment uuid, p_approve boolean, p_outcome text, p_trace uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    h payments.transfer_hold%ROWTYPE;
BEGIN
    SELECT * INTO h FROM payments.transfer_hold x WHERE x.payment_id = p_payment;
    IF NOT FOUND THEN RAISE EXCEPTION 'No such hold' USING ERRCODE = 'ZKNFD'; END IF;
    PERFORM pg_advisory_xact_lock_shared(7401, hashtext(h.customer_id::text));
    PERFORM pg_advisory_xact_lock(7402, hashtext(least(h.source_account, h.target_account)::text));
    PERFORM pg_advisory_xact_lock(7402, hashtext(greatest(h.source_account, h.target_account)::text));
    SELECT * INTO h FROM payments.transfer_hold x WHERE x.payment_id = p_payment FOR UPDATE;
    IF h.state <> 'HELD' THEN RETURN h.state; END IF;
    IF NOT p_approve THEN
        IF p_outcome NOT IN ('REJECTED','CANCELLED') THEN RAISE EXCEPTION 'Bad outcome' USING ERRCODE = '22023'; END IF;
        UPDATE payments.transfer_hold SET state = 'RELEASED', outcome = p_outcome, decided_at = clock_timestamp()
            WHERE payment_id = p_payment;
        RETURN 'RELEASED';
    END IF;
    UPDATE payments.transfer_hold SET state = 'POSTED', outcome = 'APPROVED', decided_at = clock_timestamp()
        WHERE payment_id = p_payment;
    INSERT INTO payments.payment(id, customer_id, request_key, intent_id, ledger_id, source_account, target_account,
        amount_kobo, currency, state, reason, tier, policy_version)
    VALUES (h.payment_id, h.customer_id, h.request_key, h.intent_id, h.ledger_id, h.source_account,
        h.target_account, h.amount_kobo, 'NGN', 'POSTED', NULL, h.tier, h.policy_version);
    INSERT INTO payments.audit(payment_id, trace_id) VALUES (h.payment_id, p_trace);
    INSERT INTO payments.outbox(payment_id, event_type) VALUES (h.payment_id, 'payment.posted');
    INSERT INTO payments.entry(payment_id, ledger_id, account_id, delta_kobo)
        VALUES (h.payment_id, h.ledger_id, h.source_account, -h.amount_kobo),
               (h.payment_id, h.ledger_id, h.target_account, h.amount_kobo);
    RETURN 'POSTED';
END;
$$;

REVOKE ALL ON FUNCTION payments.guard_hold(), payments.hold_transfer(bytea, uuid, uuid, text, integer),
    payments.hold_for_key(bytea, uuid, uuid), payments.holds(bytea), payments.settle_hold(uuid, boolean, text, uuid)
    FROM PUBLIC;
GRANT EXECUTE ON FUNCTION payments.hold_transfer(bytea, uuid, uuid, text, integer),
    payments.hold_for_key(bytea, uuid, uuid), payments.holds(bytea) TO zk_payments_writer;
