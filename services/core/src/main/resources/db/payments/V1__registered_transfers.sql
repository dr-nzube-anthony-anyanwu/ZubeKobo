-- Separate payments history for transfers between registered wallets. Run as zk_payments_owner.
-- Java decides each payment after the locks taken here. Constraint triggers re-check the evidence at commit.

CREATE FUNCTION payments.lagos_day_start(moment timestamptz) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    SELECT date_trunc('day', moment AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos';
$$;

-- A server-held review. The customer confirms this row, never free-form amounts or accounts.
CREATE TABLE payments.intent (
    id uuid PRIMARY KEY,
    customer_id uuid NOT NULL REFERENCES identity.customer_profile(customer_id) ON DELETE RESTRICT,
    ledger_id uuid NOT NULL,
    source_account uuid NOT NULL,
    target_account uuid NOT NULL,
    amount_kobo bigint NOT NULL CHECK (amount_kobo BETWEEN 1 AND 100000000000),
    currency text NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
    fee_kobo bigint NOT NULL DEFAULT 0 CHECK (fee_kobo = 0),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz NOT NULL,
    CHECK (source_account <> target_account),
    CHECK (expires_at > created_at),
    FOREIGN KEY (ledger_id, source_account) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (ledger_id, target_account) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT
);

-- One request key per customer across all logins, and one confirmation per review.
CREATE TABLE payments.claim (
    customer_id uuid NOT NULL REFERENCES identity.customer_profile(customer_id) ON DELETE RESTRICT,
    request_key uuid NOT NULL,
    intent_id uuid NOT NULL UNIQUE REFERENCES payments.intent(id) ON DELETE RESTRICT,
    payment_id uuid NOT NULL UNIQUE,
    PRIMARY KEY (customer_id, request_key)
);

CREATE TABLE payments.payment (
    id uuid PRIMARY KEY,
    customer_id uuid NOT NULL,
    request_key uuid NOT NULL,
    intent_id uuid NOT NULL UNIQUE REFERENCES payments.intent(id) ON DELETE RESTRICT,
    ledger_id uuid NOT NULL,
    source_account uuid NOT NULL,
    target_account uuid NOT NULL,
    amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
    currency text NOT NULL CHECK (currency = 'NGN'),
    state text NOT NULL CHECK (state IN ('POSTED','DECLINED')),
    reason text CHECK ((state = 'POSTED' AND reason IS NULL) OR (state = 'DECLINED' AND reason IN
        ('INSUFFICIENT_FUNDS','LIMIT_UNVERIFIED','LIMIT_SINGLE','LIMIT_DAILY'))),
    tier text NOT NULL CHECK (tier IN ('UNVERIFIED','TIER_1','TIER_2','TIER_3')),
    policy_version integer NOT NULL CHECK (policy_version >= 1),
    reference text COLLATE "C" NOT NULL UNIQUE
        DEFAULT ('ZKT-' || upper(replace(gen_random_uuid()::text, '-', ''))) CHECK (reference ~ '^ZKT-[0-9A-F]{32}$'),
    decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    FOREIGN KEY (customer_id, request_key) REFERENCES payments.claim(customer_id, request_key) ON DELETE RESTRICT,
    FOREIGN KEY (ledger_id, source_account) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (ledger_id, target_account) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT
);
CREATE INDEX payment_outgoing ON payments.payment(source_account, decided_at, id);
CREATE INDEX payment_incoming ON payments.payment(target_account, decided_at, id) WHERE state = 'POSTED';

CREATE TABLE payments.entry (
    payment_id uuid NOT NULL REFERENCES payments.payment(id) ON DELETE RESTRICT,
    ledger_id uuid NOT NULL,
    account_id uuid NOT NULL,
    delta_kobo bigint NOT NULL CHECK (delta_kobo <> 0),
    PRIMARY KEY (payment_id, account_id),
    FOREIGN KEY (ledger_id, account_id) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT
);
CREATE INDEX entry_by_account ON payments.entry(ledger_id, account_id);

CREATE TABLE payments.audit (
    payment_id uuid PRIMARY KEY REFERENCES payments.payment(id) ON DELETE RESTRICT,
    trace_id uuid NOT NULL,
    occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE payments.outbox (
    event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id uuid NOT NULL UNIQUE REFERENCES payments.payment(id) ON DELETE RESTRICT,
    event_type text NOT NULL CHECK (event_type IN ('payment.posted','payment.declined')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- Posted balance of a registered account: its opening grant plus every transfer line.
CREATE FUNCTION payments.posted_balance(p_ledger uuid, p_account uuid) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT (coalesce((SELECT sum(o.delta_kobo) FROM finance.opening_entry o
                      WHERE o.ledger_id = p_ledger AND o.account_id = p_account), 0)
          + coalesce((SELECT sum(e.delta_kobo) FROM payments.entry e
                      WHERE e.ledger_id = p_ledger AND e.account_id = p_account), 0))::bigint;
$$;

-- Posted outgoing payments since Lagos midnight. Registered provider holds join this sum in phase D.
CREATE FUNCTION payments.used_today(p_account uuid) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    SELECT coalesce(sum(p.amount_kobo), 0)::bigint FROM payments.payment p
    WHERE p.source_account = p_account AND p.state = 'POSTED'
      AND p.decided_at >= payments.lagos_day_start(clock_timestamp());
$$;

CREATE FUNCTION payments.wallet_of(p_customer uuid)
RETURNS TABLE(w_ledger uuid, w_account uuid, w_reference text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    SELECT w.ledger_id, w.account_id, w.reference
    FROM finance.wallet_owner o
    JOIN finance.wallet w ON (w.ledger_id, w.owner_id) = (o.ledger_id, o.id) AND w.currency = 'NGN'
    WHERE o.customer_id = p_customer;
$$;

CREATE FUNCTION payments.signed_in(digest bytea) RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := identity.session_actor(digest);
BEGIN
    IF v_actor IS NULL THEN RAISE EXCEPTION 'Not signed in' USING ERRCODE = 'ZKAUT'; END IF;
    RETURN v_actor;
END;
$$;

-- Review: resolve a full wallet reference in the same ledger. Return only a name and masked reference.
CREATE FUNCTION payments.create_intent(digest bytea, p_reference text, p_amount bigint)
RETURNS TABLE(r_intent uuid, r_name text, r_reference text, r_amount bigint, r_fee bigint, r_expires timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    src record;
    dst record;
    created uuid := gen_random_uuid();
    expiry timestamptz := clock_timestamp() + interval '5 minutes';
BEGIN
    IF p_amount IS NULL OR p_amount < 1 OR p_amount > 100000000000 THEN
        RAISE EXCEPTION 'Invalid amount' USING ERRCODE = 'ZKINV';
    END IF;
    SELECT * INTO src FROM payments.wallet_of(v_actor);
    IF NOT FOUND THEN RAISE EXCEPTION 'No wallet' USING ERRCODE = 'ZKAUT'; END IF;
    SELECT w.account_id AS account, w.reference AS reference, p.display_name AS name INTO dst
        FROM finance.wallet w
        JOIN finance.wallet_owner o ON (o.ledger_id, o.id) = (w.ledger_id, w.owner_id)
        JOIN identity.customer_profile p ON p.customer_id = o.customer_id
        WHERE w.reference = p_reference AND w.currency = 'NGN' AND w.ledger_id = src.w_ledger;
    IF NOT FOUND THEN RAISE EXCEPTION 'Recipient not found' USING ERRCODE = 'ZKNFD'; END IF;
    IF dst.account = src.w_account THEN RAISE EXCEPTION 'Cannot pay yourself' USING ERRCODE = 'ZKSLF'; END IF;
    INSERT INTO payments.intent(id, customer_id, ledger_id, source_account, target_account, amount_kobo, expires_at)
        VALUES (created, v_actor, src.w_ledger, src.w_account, dst.account, p_amount, expiry);
    RETURN QUERY SELECT created, dst.name::text, ('ZK-…' || right(dst.reference, 4))::text, p_amount, 0::bigint, expiry;
END;
$$;

-- Claim the request key before anything else. The same key on the same review is a replay.
-- A unique-key insert waits for a concurrent claim to commit or roll back, so only one wins.
CREATE FUNCTION payments.claim(digest bytea, p_intent uuid, p_key uuid, p_payment uuid)
RETURNS TABLE(r_actor uuid, r_status text, r_payment uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    v_owner uuid;
    existing record;
BEGIN
    SELECT i.customer_id INTO v_owner FROM payments.intent i WHERE i.id = p_intent;
    IF v_owner IS DISTINCT FROM v_actor THEN RAISE EXCEPTION 'Review not found' USING ERRCODE = 'ZKNFD'; END IF;
    INSERT INTO payments.claim(customer_id, request_key, intent_id, payment_id)
        VALUES (v_actor, p_key, p_intent, p_payment) ON CONFLICT DO NOTHING;
    IF FOUND THEN
        RETURN QUERY SELECT v_actor, 'NEW'::text, p_payment;
        RETURN;
    END IF;
    SELECT c.intent_id, c.payment_id INTO existing FROM payments.claim c
        WHERE c.customer_id = v_actor AND c.request_key = p_key;
    IF FOUND AND existing.intent_id = p_intent THEN
        RETURN QUERY SELECT v_actor, 'REPLAY'::text, existing.payment_id;
        RETURN;
    END IF;
    RAISE EXCEPTION 'Request key or review already used' USING ERRCODE = 'ZKCON';
END;
$$;

-- Lock in a fixed order, then read fresh values: the customer's tier (shared, so approvals wait),
-- then both accounts in ascending UUID order. Every later statement sees all committed payments.
CREATE FUNCTION payments.lock_for_confirm(digest bytea, p_intent uuid)
RETURNS TABLE(r_ledger uuid, r_source uuid, r_target uuid, r_amount bigint, r_expired boolean,
              r_tier text, r_policy integer, r_per_payment bigint, r_daily bigint, r_used bigint, r_available bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    i record;
    current_tier text;
    pol record;
BEGIN
    SELECT x.ledger_id, x.source_account, x.target_account, x.amount_kobo, x.expires_at INTO i
        FROM payments.intent x WHERE x.id = p_intent AND x.customer_id = v_actor;
    IF NOT FOUND THEN RAISE EXCEPTION 'Review not found' USING ERRCODE = 'ZKNFD'; END IF;
    PERFORM pg_advisory_xact_lock_shared(7401, hashtext(v_actor::text));
    PERFORM pg_advisory_xact_lock(7402, hashtext(least(i.source_account, i.target_account)::text));
    PERFORM pg_advisory_xact_lock(7402, hashtext(greatest(i.source_account, i.target_account)::text));
    SELECT t.tier INTO STRICT current_tier FROM verify.customer_tier t WHERE t.customer_id = v_actor;
    SELECT p.version, p.per_payment_kobo, p.daily_kobo INTO STRICT pol FROM verify.limit_policy p
        WHERE p.tier = current_tier AND p.effective_from <= clock_timestamp()
        ORDER BY p.version DESC LIMIT 1;
    RETURN QUERY SELECT i.ledger_id, i.source_account, i.target_account, i.amount_kobo,
        i.expires_at <= clock_timestamp(), current_tier, pol.version, pol.per_payment_kobo, pol.daily_kobo,
        payments.used_today(i.source_account), payments.posted_balance(i.ledger_id, i.source_account);
END;
$$;

-- Participant projection. The sender sees outgoing lines with decline reasons. The recipient sees
-- posted incoming lines only. Nobody sees the other side's balance or other payments.
CREATE FUNCTION payments.lines(v_actor uuid)
RETURNS TABLE(r_id uuid, r_direction text, r_amount bigint, r_currency text, r_state text, r_reason text,
              r_counterparty text, r_counterparty_ref text, r_reference text, r_at timestamptz)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    WITH me AS MATERIALIZED (SELECT w_ledger, w_account FROM payments.wallet_of(v_actor))
    SELECT p.id, CASE WHEN p.source_account = me.w_account THEN 'OUT' ELSE 'IN' END,
           p.amount_kobo, p.currency, p.state,
           CASE WHEN p.source_account = me.w_account THEN p.reason END,
           cp.display_name, 'ZK-…' || right(cw.reference, 4), p.reference, p.decided_at
    FROM me
    JOIN payments.payment p ON p.ledger_id = me.w_ledger
         AND (p.source_account = me.w_account OR (p.target_account = me.w_account AND p.state = 'POSTED'))
    JOIN finance.wallet cw ON cw.ledger_id = p.ledger_id
         AND cw.account_id = CASE WHEN p.source_account = me.w_account THEN p.target_account ELSE p.source_account END
    JOIN finance.wallet_owner co ON (co.ledger_id, co.id) = (cw.ledger_id, cw.owner_id)
    JOIN identity.customer_profile cp ON cp.customer_id = co.customer_id;
$$;

CREATE FUNCTION payments.receipt(digest bytea, p_payment uuid)
RETURNS TABLE(r_id uuid, r_direction text, r_amount bigint, r_currency text, r_state text, r_reason text,
              r_counterparty text, r_counterparty_ref text, r_reference text, r_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT * FROM payments.lines(payments.signed_in(digest)) l WHERE l.r_id = p_payment;
$$;

CREATE FUNCTION payments.history(digest bytea, p_before_at timestamptz, p_before_id uuid, p_limit integer)
RETURNS TABLE(r_id uuid, r_direction text, r_amount bigint, r_currency text, r_state text, r_reason text,
              r_counterparty text, r_counterparty_ref text, r_reference text, r_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT * FROM payments.lines(payments.signed_in(digest)) l
    WHERE p_before_at IS NULL OR (l.r_at, l.r_id) < (p_before_at, p_before_id)
    ORDER BY l.r_at DESC, l.r_id DESC
    LIMIT least(greatest(p_limit, 1), 50);
$$;

CREATE FUNCTION payments.limits(digest bytea)
RETURNS TABLE(r_tier text, r_policy integer, r_per_payment bigint, r_daily bigint, r_used bigint, r_resets timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    WITH me AS MATERIALIZED (SELECT payments.signed_in(digest) AS id),
         t AS (SELECT c.tier FROM me JOIN verify.customer_tier c ON c.customer_id = me.id),
         pol AS (SELECT p.version, p.per_payment_kobo, p.daily_kobo FROM t JOIN verify.limit_policy p
                 ON p.tier = t.tier AND p.effective_from <= clock_timestamp() ORDER BY p.version DESC LIMIT 1)
    SELECT t.tier, pol.version, pol.per_payment_kobo, pol.daily_kobo,
           payments.used_today((SELECT w_account FROM payments.wallet_of((SELECT id FROM me)))),
           payments.lagos_day_start(clock_timestamp()) + interval '1 day'
    FROM t, pol;
$$;

-- Evidence at commit: the payment matches its claimed review, has audit and outbox, and a posting
-- has exactly one debit and one credit of the amount. The sender's balance never goes below zero.
CREATE FUNCTION payments.check_payment() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    n_lines integer;
    total bigint;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM payments.claim c JOIN payments.intent i ON i.id = c.intent_id
        WHERE c.payment_id = NEW.id AND c.customer_id = NEW.customer_id AND c.request_key = NEW.request_key
          AND c.intent_id = NEW.intent_id AND i.customer_id = NEW.customer_id
          AND (i.ledger_id, i.source_account, i.target_account, i.amount_kobo, i.currency)
            = (NEW.ledger_id, NEW.source_account, NEW.target_account, NEW.amount_kobo, NEW.currency)
    ) THEN
        RAISE EXCEPTION 'Payment does not match its claimed review' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM payments.audit a WHERE a.payment_id = NEW.id)
       OR NOT EXISTS (SELECT 1 FROM payments.outbox o WHERE o.payment_id = NEW.id
                      AND o.event_type = 'payment.' || lower(NEW.state)) THEN
        RAISE EXCEPTION 'Payment evidence missing' USING ERRCODE = '23514';
    END IF;
    SELECT count(*), coalesce(sum(e.delta_kobo), 0) INTO n_lines, total FROM payments.entry e WHERE e.payment_id = NEW.id;
    IF NEW.state = 'POSTED' THEN
        IF n_lines <> 2 OR total <> 0
           OR NOT EXISTS (SELECT 1 FROM payments.entry e WHERE e.payment_id = NEW.id
                          AND e.account_id = NEW.source_account AND e.delta_kobo = -NEW.amount_kobo)
           OR NOT EXISTS (SELECT 1 FROM payments.entry e WHERE e.payment_id = NEW.id
                          AND e.account_id = NEW.target_account AND e.delta_kobo = NEW.amount_kobo) THEN
            RAISE EXCEPTION 'Unbalanced posting' USING ERRCODE = '23514';
        END IF;
        IF payments.posted_balance(NEW.ledger_id, NEW.source_account) < 0 THEN
            RAISE EXCEPTION 'Posting would overdraw the sender' USING ERRCODE = '23514';
        END IF;
    ELSIF n_lines <> 0 THEN
        RAISE EXCEPTION 'A declined payment has no entries' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER payment_evidence AFTER INSERT ON payments.payment
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION payments.check_payment();

CREATE FUNCTION payments.check_entry() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM payments.payment p WHERE p.id = NEW.payment_id AND p.state = 'POSTED'
                   AND p.ledger_id = NEW.ledger_id AND NEW.account_id IN (p.source_account, p.target_account)) THEN
        RAISE EXCEPTION 'Entry does not belong to a posted payment' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER entry_guard BEFORE INSERT ON payments.entry FOR EACH ROW EXECUTE FUNCTION payments.check_entry();

-- Read-only reconciliation. A healthy ledger returns no rows.
CREATE VIEW payments.ledger_issue AS
    SELECT 'UNBALANCED_POSTING'::text AS issue, p.id AS subject
    FROM payments.payment p LEFT JOIN payments.entry e ON e.payment_id = p.id
    WHERE p.state = 'POSTED' GROUP BY p.id HAVING count(e.payment_id) <> 2 OR coalesce(sum(e.delta_kobo), 0) <> 0
    UNION ALL
    SELECT 'NEGATIVE_BALANCE', a.id FROM finance.account a
    WHERE a.kind = 'CUSTOMER' AND payments.posted_balance(a.ledger_id, a.id) < 0;

REVOKE ALL ON FUNCTION payments.lagos_day_start(timestamptz), payments.posted_balance(uuid, uuid),
    payments.used_today(uuid), payments.wallet_of(uuid), payments.signed_in(bytea),
    payments.create_intent(bytea, text, bigint), payments.claim(bytea, uuid, uuid, uuid),
    payments.lock_for_confirm(bytea, uuid), payments.lines(uuid), payments.receipt(bytea, uuid),
    payments.history(bytea, timestamptz, uuid, integer), payments.limits(bytea),
    payments.check_payment(), payments.check_entry() FROM PUBLIC;
GRANT USAGE ON SCHEMA payments TO zk_payments_writer;
GRANT EXECUTE ON FUNCTION payments.create_intent(bytea, text, bigint), payments.claim(bytea, uuid, uuid, uuid),
    payments.lock_for_confirm(bytea, uuid), payments.receipt(bytea, uuid),
    payments.history(bytea, timestamptz, uuid, integer), payments.limits(bytea) TO zk_payments_writer;
GRANT INSERT (id, customer_id, request_key, intent_id, ledger_id, source_account, target_account, amount_kobo,
    currency, state, reason, tier, policy_version) ON payments.payment TO zk_payments_writer;
GRANT INSERT (payment_id, ledger_id, account_id, delta_kobo) ON payments.entry TO zk_payments_writer;
GRANT INSERT (payment_id, trace_id) ON payments.audit TO zk_payments_writer;
GRANT INSERT (payment_id, event_type) ON payments.outbox TO zk_payments_writer;
