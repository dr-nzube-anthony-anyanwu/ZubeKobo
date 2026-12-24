-- Phase H: send to a ten-digit account number. Resolution reuses the existing review (create_intent),
-- so limits, holds, confirmation, idempotency and retries are unchanged. Numbers are identifiers only.

-- How a counterpart's number is shown on receipts, statements and reviews: the last four digits.
CREATE FUNCTION payments.masked_number(p_ledger uuid, p_account uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    SELECT '•••• ' || right(n.number, 4) FROM finance.account_number n
    WHERE n.ledger_id = p_ledger AND n.account_id = p_account;
$$;

-- Lookups by number are budgeted per customer, whether or not the number exists, so the route cannot
-- be used to list accounts. Rows older than a day are removed as new ones arrive.
CREATE TABLE payments.number_lookup (
    customer_id uuid NOT NULL REFERENCES identity.customer_profile(customer_id) ON DELETE RESTRICT,
    at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX number_lookup_recent ON payments.number_lookup(customer_id, at);

CREATE FUNCTION payments.spend_lookup(v_actor uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(7405, hashtext(v_actor::text));
    DELETE FROM payments.number_lookup WHERE customer_id = v_actor AND at < clock_timestamp() - interval '1 day';
    IF (SELECT count(*) FROM payments.number_lookup
        WHERE customer_id = v_actor AND at > clock_timestamp() - interval '10 minutes') >= 30 THEN
        RAISE EXCEPTION 'Too many account lookups' USING ERRCODE = 'ZKLIM';
    END IF;
    INSERT INTO payments.number_lookup(customer_id) VALUES (v_actor);
END;
$$;

-- The wallet behind a complete number in the caller's ledger, or nothing. Never a partial match.
CREATE FUNCTION payments.wallet_by_number(v_actor uuid, p_number text)
RETURNS TABLE(w_reference text, w_ledger uuid, w_account uuid)
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF p_number IS NULL OR p_number !~ '^[0-9]{10}$' THEN
        RAISE EXCEPTION 'Invalid account number' USING ERRCODE = 'ZKINV';
    END IF;
    PERFORM payments.spend_lookup(v_actor);
    RETURN QUERY
        SELECT w.reference::text, w.ledger_id, w.account_id
        FROM finance.account_number n
        JOIN finance.wallet w ON (w.ledger_id, w.account_id) = (n.ledger_id, n.account_id) AND w.currency = 'NGN'
        WHERE n.number = p_number COLLATE "C"
          AND n.ledger_id = (SELECT x.w_ledger FROM payments.wallet_of(v_actor) x);
END;
$$;

-- The caller's own number (the full value is shown only to its owner).
CREATE FUNCTION payments.own_account_number(digest bytea) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT n.number FROM payments.wallet_of(payments.signed_in(digest)) w
    JOIN finance.account_number n ON (n.ledger_id, n.account_id) = (w.w_ledger, w.w_account);
$$;

-- Review a transfer to an account number. No row means no such account (the lookup still counts).
-- The review is the same server-held intent as before, bound to this sender, recipient and amount.
CREATE FUNCTION payments.create_intent_by_number(digest bytea, p_number text, p_amount bigint)
RETURNS TABLE(r_intent uuid, r_name text, r_reference text, r_amount bigint, r_fee bigint, r_expires timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    dst record;
BEGIN
    SELECT * INTO dst FROM payments.wallet_by_number(v_actor, p_number);
    IF NOT FOUND THEN RETURN; END IF;
    RETURN QUERY
        SELECT i.r_intent, i.r_name, payments.masked_number(dst.w_ledger, dst.w_account), i.r_amount, i.r_fee, i.r_expires
        FROM payments.create_intent(digest, dst.w_reference, p_amount) i;
END;
$$;

-- Save a recipient by account number. No row means no such account. Otherwise the same rules as
-- saving by reference: one entry per person, the same key replays, at most 50.
CREATE FUNCTION payments.add_beneficiary_by_number(digest bytea, p_key uuid, p_number text, p_nickname text)
RETURNS TABLE(r_id uuid, r_replay boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    dst record;
BEGIN
    SELECT * INTO dst FROM payments.wallet_by_number(v_actor, p_number);
    IF NOT FOUND THEN RETURN; END IF;
    RETURN QUERY SELECT * FROM payments.add_beneficiary(digest, p_key, dst.w_reference, p_nickname);
END;
$$;

-- Saved recipients with the account number. Existing entries point at the same wallet as before,
-- because they store the internal account, not the text the customer typed.
CREATE FUNCTION payments.recipients(digest bytea)
RETURNS TABLE(r_id uuid, r_nickname text, r_name text, r_reference text, r_number text, r_created timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT b.id, b.nickname, p.display_name, w.reference, n.number, b.created_at
    FROM payments.beneficiary b
    JOIN finance.wallet w ON w.ledger_id = b.ledger_id AND w.account_id = b.target_account
    JOIN finance.wallet_owner o ON (o.ledger_id, o.id) = (w.ledger_id, w.owner_id)
    JOIN identity.customer_profile p ON p.customer_id = o.customer_id
    LEFT JOIN finance.account_number n ON (n.ledger_id, n.account_id) = (w.ledger_id, w.account_id)
    WHERE b.customer_id = payments.signed_in(digest) AND b.removed_at IS NULL
    ORDER BY lower(b.nickname), b.id;
$$;

-- Receipts and statements now show the counterpart's masked account number. Same signature, so every
-- caller (receipt, history, statement, period statement) picks it up. Old rows are not rewritten.
CREATE OR REPLACE FUNCTION payments.lines(v_actor uuid)
RETURNS TABLE(r_id uuid, r_direction text, r_amount bigint, r_currency text, r_state text, r_reason text,
              r_counterparty text, r_counterparty_ref text, r_reference text, r_at timestamptz)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    WITH me AS MATERIALIZED (SELECT w_ledger, w_account FROM payments.wallet_of(v_actor))
    SELECT p.id, CASE WHEN p.source_account = me.w_account THEN 'OUT' ELSE 'IN' END,
           p.amount_kobo, p.currency, p.state,
           CASE WHEN p.source_account = me.w_account THEN p.reason END,
           cp.display_name,
           coalesce(payments.masked_number(cw.ledger_id, cw.account_id), 'ZK-…' || right(cw.reference, 4)),
           p.reference, p.decided_at
    FROM me
    JOIN payments.payment p ON p.ledger_id = me.w_ledger
         AND (p.source_account = me.w_account OR (p.target_account = me.w_account AND p.state = 'POSTED'))
    JOIN finance.wallet cw ON cw.ledger_id = p.ledger_id
         AND cw.account_id = CASE WHEN p.source_account = me.w_account THEN p.target_account ELSE p.source_account END
    JOIN finance.wallet_owner co ON (co.ledger_id, co.id) = (cw.ledger_id, cw.owner_id)
    JOIN identity.customer_profile cp ON cp.customer_id = co.customer_id;
$$;

REVOKE ALL ON FUNCTION payments.masked_number(uuid, uuid), payments.spend_lookup(uuid),
    payments.wallet_by_number(uuid, text), payments.own_account_number(bytea),
    payments.create_intent_by_number(bytea, text, bigint), payments.add_beneficiary_by_number(bytea, uuid, text, text),
    payments.recipients(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION payments.own_account_number(bytea), payments.create_intent_by_number(bytea, text, bigint),
    payments.add_beneficiary_by_number(bytea, uuid, text, text), payments.recipients(bytea) TO zk_payments_writer;
