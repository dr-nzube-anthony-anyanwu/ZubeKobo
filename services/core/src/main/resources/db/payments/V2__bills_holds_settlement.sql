-- Phase D. Simulated electricity bills on the registered ledger: review, reserve a hold, call the
-- Go simulator outside any lock, then settle exactly once on SUCCESS or release exactly once on FAILED.
-- Uncertain outcomes keep the hold. Forward migration: V1 objects are replaced, never edited in history.

-- ---- catalogue: fictional billers and meters (fixtures, never real numbers) -------------------------
CREATE TABLE payments.biller (
    code text PRIMARY KEY CHECK (code ~ '^DEMO-[A-Z]+-[0-9]{2}$'),
    name text NOT NULL
);
INSERT INTO payments.biller VALUES
    ('DEMO-POWER-01', 'Lagos Sample Power (fictional)'),
    ('DEMO-POWER-02', 'Enugu Demo Electric (fictional)');

CREATE TABLE payments.meter (
    number text PRIMARY KEY CHECK (number ~ '^ZKM-[0-9]{4}-[0-9]{4}$'),
    biller text NOT NULL REFERENCES payments.biller(code),
    holder text NOT NULL,
    address text NOT NULL,
    scenario text NOT NULL CHECK (scenario IN ('IMMEDIATE_SUCCESS','IMMEDIATE_FAILURE','DELAYED_SUCCESS','DELAYED_FAILURE'))
);
INSERT INTO payments.meter VALUES
    ('ZKM-1000-0001', 'DEMO-POWER-01', 'Sample Household A', '12 Sample Close, Lagos (fictional)', 'IMMEDIATE_SUCCESS'),
    ('ZKM-1000-0002', 'DEMO-POWER-01', 'Sample Household B', '3 Example Road, Lagos (fictional)', 'DELAYED_SUCCESS'),
    ('ZKM-1000-0003', 'DEMO-POWER-01', 'Sample Shop C', '9 Fiction Street, Lagos (fictional)', 'IMMEDIATE_FAILURE'),
    ('ZKM-2000-0004', 'DEMO-POWER-02', 'Sample Household D', '7 Fiction Avenue, Enugu (fictional)', 'DELAYED_FAILURE');

-- ---- reviews, claims and bills ----------------------------------------------------------------------
CREATE TABLE payments.bill_intent (
    id uuid PRIMARY KEY,
    customer_id uuid NOT NULL REFERENCES identity.customer_profile(customer_id) ON DELETE RESTRICT,
    ledger_id uuid NOT NULL,
    account_id uuid NOT NULL,
    meter text NOT NULL REFERENCES payments.meter(number),
    amount_kobo bigint NOT NULL CHECK (amount_kobo BETWEEN 1 AND 100000000),
    fee_kobo bigint NOT NULL DEFAULT 0 CHECK (fee_kobo = 0),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz NOT NULL,
    CHECK (expires_at > created_at),
    FOREIGN KEY (ledger_id, account_id) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT
);

CREATE TABLE payments.bill_claim (
    customer_id uuid NOT NULL REFERENCES identity.customer_profile(customer_id) ON DELETE RESTRICT,
    request_key uuid NOT NULL,
    intent_id uuid NOT NULL UNIQUE REFERENCES payments.bill_intent(id) ON DELETE RESTRICT,
    bill_id uuid NOT NULL UNIQUE,
    PRIMARY KEY (customer_id, request_key)
);

-- One row per confirmed review. State changes only through the functions below.
CREATE TABLE payments.bill (
    id uuid PRIMARY KEY,
    customer_id uuid NOT NULL,
    request_key uuid NOT NULL,
    intent_id uuid NOT NULL UNIQUE REFERENCES payments.bill_intent(id) ON DELETE RESTRICT,
    ledger_id uuid NOT NULL,
    account_id uuid NOT NULL,
    biller_account uuid NOT NULL,
    meter text NOT NULL REFERENCES payments.meter(number),
    amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
    provider_ref text COLLATE "C" NOT NULL UNIQUE CHECK (provider_ref ~ '^zkb-[0-9a-f]{32}$'),
    scenario text NOT NULL,
    state text NOT NULL CHECK (state IN ('RESERVED','POSTED','RELEASED','DECLINED')),
    hold text NOT NULL CHECK (hold IN ('ACTIVE','CONSUMED','RELEASED','NONE')),
    reason text,
    tier text NOT NULL,
    policy_version integer NOT NULL,
    token text,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    settled_at timestamptz,
    CHECK ((state = 'RESERVED' AND hold = 'ACTIVE' AND reason IS NULL AND token IS NULL AND settled_at IS NULL)
        OR (state = 'POSTED' AND hold = 'CONSUMED' AND reason IS NULL AND token IS NOT NULL AND settled_at IS NOT NULL)
        OR (state = 'RELEASED' AND hold = 'RELEASED' AND reason = 'PROVIDER_FAILED' AND token IS NULL AND settled_at IS NOT NULL)
        OR (state = 'DECLINED' AND hold = 'NONE' AND reason IN ('INSUFFICIENT_FUNDS','LIMIT_UNVERIFIED','LIMIT_SINGLE','LIMIT_DAILY')
            AND token IS NULL)),
    FOREIGN KEY (customer_id, request_key) REFERENCES payments.bill_claim(customer_id, request_key) ON DELETE RESTRICT,
    FOREIGN KEY (ledger_id, account_id) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (ledger_id, biller_account) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT
);
CREATE INDEX active_holds ON payments.bill(account_id) WHERE hold = 'ACTIVE';
CREATE INDEX bills_by_account ON payments.bill(account_id, created_at, id);
CREATE INDEX bills_settled ON payments.bill(account_id, settled_at) WHERE state = 'POSTED';

-- Provider attempts and observations, as in demo V5: one PUT ever, later GETs, lease fencing.
CREATE TABLE payments.bill_attempt (
    bill_id uuid NOT NULL REFERENCES payments.bill(id) ON DELETE RESTRICT,
    attempt integer NOT NULL CHECK (attempt >= 1),
    method text NOT NULL CHECK (method IN ('PUT','GET')),
    trace_id uuid NOT NULL,
    claimed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    lease_until timestamptz NOT NULL,
    PRIMARY KEY (bill_id, attempt),
    CHECK ((attempt = 1) = (method = 'PUT'))
);
CREATE TABLE payments.bill_observation (
    bill_id uuid NOT NULL,
    attempt integer NOT NULL,
    outcome text NOT NULL CHECK (outcome IN ('SUCCESS','FAILED','PENDING','UNKNOWN','CONFLICT')),
    observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (bill_id, attempt),
    FOREIGN KEY (bill_id, attempt) REFERENCES payments.bill_attempt(bill_id, attempt) ON DELETE RESTRICT
);

CREATE TABLE payments.bill_entry (
    bill_id uuid NOT NULL REFERENCES payments.bill(id) ON DELETE RESTRICT,
    ledger_id uuid NOT NULL,
    account_id uuid NOT NULL,
    delta_kobo bigint NOT NULL CHECK (delta_kobo <> 0),
    PRIMARY KEY (bill_id, account_id),
    FOREIGN KEY (ledger_id, account_id) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT
);
CREATE INDEX bill_entry_by_account ON payments.bill_entry(ledger_id, account_id);

CREATE TABLE payments.bill_outbox (
    event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_id uuid NOT NULL REFERENCES payments.bill(id) ON DELETE RESTRICT,
    event_type text NOT NULL CHECK (event_type IN ('bill.reserved','bill.posted','bill.released','bill.declined')),
    trace_id uuid,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (bill_id, event_type)
);

-- ---- balances, holds and daily usage now include bills ---------------------------------------------
CREATE OR REPLACE FUNCTION payments.posted_balance(p_ledger uuid, p_account uuid) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT (coalesce((SELECT sum(o.delta_kobo) FROM finance.opening_entry o
                      WHERE o.ledger_id = p_ledger AND o.account_id = p_account), 0)
          + coalesce((SELECT sum(e.delta_kobo) FROM payments.entry e
                      WHERE e.ledger_id = p_ledger AND e.account_id = p_account), 0)
          + coalesce((SELECT sum(b.delta_kobo) FROM payments.bill_entry b
                      WHERE b.ledger_id = p_ledger AND b.account_id = p_account), 0))::bigint;
$$;

CREATE FUNCTION payments.active_holds(p_account uuid) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    SELECT coalesce(sum(b.amount_kobo), 0)::bigint FROM payments.bill b
    WHERE b.account_id = p_account AND b.hold = 'ACTIVE';
$$;

-- Posted outflows since Lagos midnight: transfers by decision time, bills by settlement time.
-- Active holds are counted separately, whatever day they were placed, until settled or released.
CREATE OR REPLACE FUNCTION payments.used_today(p_account uuid) RETURNS bigint
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    SELECT (coalesce((SELECT sum(p.amount_kobo) FROM payments.payment p
                      WHERE p.source_account = p_account AND p.state = 'POSTED'
                        AND p.decided_at >= payments.lagos_day_start(clock_timestamp())), 0)
          + coalesce((SELECT sum(b.amount_kobo) FROM payments.bill b
                      WHERE b.account_id = p_account AND b.state = 'POSTED'
                        AND b.settled_at >= payments.lagos_day_start(clock_timestamp())), 0))::bigint;
$$;

-- Transfers: available now excludes active holds, and the daily check adds holds. New r_holds column.
DROP FUNCTION payments.lock_for_confirm(bytea, uuid);
CREATE FUNCTION payments.lock_for_confirm(digest bytea, p_intent uuid)
RETURNS TABLE(r_ledger uuid, r_source uuid, r_target uuid, r_amount bigint, r_expired boolean,
              r_tier text, r_policy integer, r_per_payment bigint, r_daily bigint, r_used bigint, r_holds bigint,
              r_available bigint)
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
        payments.used_today(i.source_account), payments.active_holds(i.source_account),
        payments.posted_balance(i.ledger_id, i.source_account) - payments.active_holds(i.source_account);
END;
$$;

DROP FUNCTION payments.limits(bytea);
CREATE FUNCTION payments.limits(digest bytea)
RETURNS TABLE(r_tier text, r_policy integer, r_per_payment bigint, r_daily bigint, r_used bigint, r_holds bigint,
              r_resets timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    WITH me AS MATERIALIZED (SELECT payments.signed_in(digest) AS id),
         acct AS (SELECT w_account FROM payments.wallet_of((SELECT id FROM me))),
         t AS (SELECT c.tier FROM me JOIN verify.customer_tier c ON c.customer_id = me.id),
         pol AS (SELECT p.version, p.per_payment_kobo, p.daily_kobo FROM t JOIN verify.limit_policy p
                 ON p.tier = t.tier AND p.effective_from <= clock_timestamp() ORDER BY p.version DESC LIMIT 1)
    SELECT t.tier, pol.version, pol.per_payment_kobo, pol.daily_kobo,
           payments.used_today((SELECT w_account FROM acct)), payments.active_holds((SELECT w_account FROM acct)),
           payments.lagos_day_start(clock_timestamp()) + interval '1 day'
    FROM t, pol;
$$;

-- The transfer evidence check now also refuses a posting that would spend held funds.
CREATE OR REPLACE FUNCTION payments.check_payment() RETURNS trigger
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
        IF payments.posted_balance(NEW.ledger_id, NEW.source_account)
           - payments.active_holds(NEW.source_account) < 0 THEN
            RAISE EXCEPTION 'Posting would spend held or missing funds' USING ERRCODE = '23514';
        END IF;
    ELSIF n_lines <> 0 THEN
        RAISE EXCEPTION 'A declined payment has no entries' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$;

-- ---- customer side: review, claim, lock and record ------------------------------------------------
CREATE FUNCTION payments.create_bill_intent(digest bytea, p_meter text, p_amount bigint)
RETURNS TABLE(r_intent uuid, r_biller text, r_meter text, r_holder text, r_address text, r_amount bigint,
              r_fee bigint, r_expires timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    src record;
    m record;
    created uuid := gen_random_uuid();
    expiry timestamptz := clock_timestamp() + interval '5 minutes';
BEGIN
    IF p_amount IS NULL OR p_amount < 1 OR p_amount > 100000000 THEN
        RAISE EXCEPTION 'Invalid amount' USING ERRCODE = 'ZKINV';
    END IF;
    SELECT x.holder, x.address, b.name INTO m FROM payments.meter x JOIN payments.biller b ON b.code = x.biller
        WHERE x.number = p_meter;
    IF NOT FOUND THEN RAISE EXCEPTION 'Meter not found' USING ERRCODE = 'ZKNFD'; END IF;
    SELECT * INTO src FROM payments.wallet_of(v_actor);
    IF NOT FOUND THEN RAISE EXCEPTION 'No wallet' USING ERRCODE = 'ZKAUT'; END IF;
    INSERT INTO payments.bill_intent(id, customer_id, ledger_id, account_id, meter, amount_kobo, expires_at)
        VALUES (created, v_actor, src.w_ledger, src.w_account, p_meter, p_amount, expiry);
    RETURN QUERY SELECT created, m.name::text, p_meter, m.holder::text, m.address::text, p_amount, 0::bigint, expiry;
END;
$$;

CREATE FUNCTION payments.claim_bill(digest bytea, p_intent uuid, p_key uuid, p_bill uuid)
RETURNS TABLE(r_actor uuid, r_status text, r_bill uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    v_owner uuid;
    existing record;
BEGIN
    SELECT i.customer_id INTO v_owner FROM payments.bill_intent i WHERE i.id = p_intent;
    IF v_owner IS DISTINCT FROM v_actor THEN RAISE EXCEPTION 'Review not found' USING ERRCODE = 'ZKNFD'; END IF;
    INSERT INTO payments.bill_claim(customer_id, request_key, intent_id, bill_id)
        VALUES (v_actor, p_key, p_intent, p_bill) ON CONFLICT DO NOTHING;
    IF FOUND THEN
        RETURN QUERY SELECT v_actor, 'NEW'::text, p_bill;
        RETURN;
    END IF;
    SELECT c.intent_id, c.bill_id INTO existing FROM payments.bill_claim c
        WHERE c.customer_id = v_actor AND c.request_key = p_key;
    IF FOUND AND existing.intent_id = p_intent THEN
        RETURN QUERY SELECT v_actor, 'REPLAY'::text, existing.bill_id;
        RETURN;
    END IF;
    RAISE EXCEPTION 'Request key or review already used' USING ERRCODE = 'ZKCON';
END;
$$;

-- Same lock order as transfers: the customer's tier (shared), then the customer's account.
CREATE FUNCTION payments.lock_bill_reserve(digest bytea, p_intent uuid)
RETURNS TABLE(r_amount bigint, r_expired boolean, r_tier text, r_policy integer, r_per_payment bigint,
              r_daily bigint, r_used bigint, r_holds bigint, r_available bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    i record;
    current_tier text;
    pol record;
BEGIN
    SELECT x.ledger_id, x.account_id, x.amount_kobo, x.expires_at INTO i
        FROM payments.bill_intent x WHERE x.id = p_intent AND x.customer_id = v_actor;
    IF NOT FOUND THEN RAISE EXCEPTION 'Review not found' USING ERRCODE = 'ZKNFD'; END IF;
    PERFORM pg_advisory_xact_lock_shared(7401, hashtext(v_actor::text));
    PERFORM pg_advisory_xact_lock(7402, hashtext(i.account_id::text));
    SELECT t.tier INTO STRICT current_tier FROM verify.customer_tier t WHERE t.customer_id = v_actor;
    SELECT p.version, p.per_payment_kobo, p.daily_kobo INTO STRICT pol FROM verify.limit_policy p
        WHERE p.tier = current_tier AND p.effective_from <= clock_timestamp()
        ORDER BY p.version DESC LIMIT 1;
    RETURN QUERY SELECT i.amount_kobo, i.expires_at <= clock_timestamp(), current_tier, pol.version,
        pol.per_payment_kobo, pol.daily_kobo, payments.used_today(i.account_id), payments.active_holds(i.account_id),
        payments.posted_balance(i.ledger_id, i.account_id) - payments.active_holds(i.account_id);
END;
$$;

-- Records Java's decision. Provider reference and scenario come from the server, never the client.
CREATE FUNCTION payments.record_bill(digest bytea, p_bill uuid, p_intent uuid, p_key uuid, p_reason text,
                                     p_tier text, p_policy integer, p_trace uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    i record;
    v_biller uuid;
    v_state text := CASE WHEN p_reason IS NULL THEN 'RESERVED' ELSE 'DECLINED' END;
BEGIN
    SELECT x.ledger_id, x.account_id, x.meter, x.amount_kobo, m.scenario INTO i
        FROM payments.bill_intent x JOIN payments.meter m ON m.number = x.meter
        JOIN payments.bill_claim c ON c.intent_id = x.id AND c.bill_id = p_bill AND c.request_key = p_key
        WHERE x.id = p_intent AND x.customer_id = v_actor AND c.customer_id = v_actor;
    IF NOT FOUND THEN RAISE EXCEPTION 'Review not found' USING ERRCODE = 'ZKNFD'; END IF;
    SELECT a.id INTO STRICT v_biller FROM finance.account a WHERE a.ledger_id = i.ledger_id AND a.kind = 'BILLER';
    INSERT INTO payments.bill(id, customer_id, request_key, intent_id, ledger_id, account_id, biller_account, meter,
                              amount_kobo, provider_ref, scenario, state, hold, reason, tier, policy_version)
        VALUES (p_bill, v_actor, p_key, p_intent, i.ledger_id, i.account_id, v_biller, i.meter, i.amount_kobo,
                'zkb-' || replace(p_bill::text, '-', ''), i.scenario, v_state,
                CASE WHEN p_reason IS NULL THEN 'ACTIVE' ELSE 'NONE' END, p_reason, p_tier, p_policy);
    INSERT INTO payments.bill_outbox(bill_id, event_type, trace_id)
        VALUES (p_bill, CASE WHEN p_reason IS NULL THEN 'bill.reserved' ELSE 'bill.declined' END, p_trace);
    -- A new hold must never take available funds below zero.
    IF p_reason IS NULL AND payments.posted_balance(i.ledger_id, i.account_id) - payments.active_holds(i.account_id) < 0 THEN
        RAISE EXCEPTION 'Hold would exceed available funds' USING ERRCODE = '23514';
    END IF;
    RETURN v_state;
END;
$$;

-- ---- worker side: attempts, observations, settlement and release ------------------------------------
-- Bills that need work. SETTLE and RELEASE when a decisive outcome is recorded but not yet applied.
-- ATTEMPT when no live lease exists and the last outcome left the payment unresolved.
CREATE FUNCTION payments.bills_due(max_rows integer)
RETURNS TABLE(r_bill uuid, r_action text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    WITH latest AS (
        SELECT DISTINCT ON (a.bill_id) a.bill_id, a.attempt, a.lease_until, a.claimed_at, o.outcome
        FROM payments.bill_attempt a LEFT JOIN payments.bill_observation o USING (bill_id, attempt)
        ORDER BY a.bill_id, a.attempt DESC)
    SELECT b.id,
           CASE WHEN l.outcome = 'SUCCESS' THEN 'SETTLE' WHEN l.outcome = 'FAILED' THEN 'RELEASE' ELSE 'ATTEMPT' END
    FROM payments.bill b LEFT JOIN latest l ON l.bill_id = b.id
    WHERE b.state = 'RESERVED'
      AND (l.bill_id IS NULL OR l.outcome IN ('SUCCESS','FAILED')
           OR (l.outcome IN ('PENDING','UNKNOWN') AND l.claimed_at <= clock_timestamp() - interval '2 seconds')
           OR (l.outcome IS NULL AND l.lease_until <= clock_timestamp()))
    ORDER BY b.created_at
    LIMIT least(greatest(max_rows, 1), 50);
$$;

-- Claim the next attempt under a lease. Only the very first attempt is a PUT. Returns no row when
-- another worker holds a live lease, the bill is no longer reserved, or the outcome is already decisive.
CREATE FUNCTION payments.claim_bill_attempt(p_bill uuid, p_lease interval)
RETURNS TABLE(r_attempt integer, r_method text, r_ref text, r_payment uuid, r_amount bigint, r_scenario text,
              r_trace uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    b record;
    prev record;
    next_attempt integer;
    trace uuid := gen_random_uuid();
BEGIN
    SELECT x.id, x.state, x.provider_ref, x.amount_kobo, x.scenario INTO b FROM payments.bill x
        WHERE x.id = p_bill FOR UPDATE;
    IF NOT FOUND OR b.state <> 'RESERVED' THEN RETURN; END IF;
    SELECT a.attempt, a.lease_until, o.outcome INTO prev
        FROM payments.bill_attempt a LEFT JOIN payments.bill_observation o USING (bill_id, attempt)
        WHERE a.bill_id = p_bill ORDER BY a.attempt DESC LIMIT 1;
    IF FOUND THEN
        IF prev.outcome IN ('SUCCESS','FAILED','CONFLICT') THEN RETURN; END IF;
        IF prev.outcome IS NULL AND prev.lease_until > clock_timestamp() THEN RETURN; END IF;
        next_attempt := prev.attempt + 1;
    ELSE
        next_attempt := 1;
    END IF;
    INSERT INTO payments.bill_attempt(bill_id, attempt, method, trace_id, lease_until)
        VALUES (p_bill, next_attempt, CASE WHEN next_attempt = 1 THEN 'PUT' ELSE 'GET' END, trace,
                clock_timestamp() + p_lease);
    RETURN QUERY SELECT next_attempt, CASE WHEN next_attempt = 1 THEN 'PUT' ELSE 'GET' END, b.provider_ref::text,
        p_bill, b.amount_kobo, b.scenario::text, trace;
END;
$$;

-- Only the latest attempt, while its lease is live, may record what the provider said.
CREATE FUNCTION payments.observe_bill(p_bill uuid, p_attempt integer, p_outcome text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    PERFORM 1 FROM payments.bill x WHERE x.id = p_bill FOR UPDATE;
    IF NOT EXISTS (SELECT 1 FROM payments.bill_attempt a WHERE a.bill_id = p_bill AND a.attempt = p_attempt
                   AND a.lease_until > clock_timestamp()
                   AND a.attempt = (SELECT max(z.attempt) FROM payments.bill_attempt z WHERE z.bill_id = p_bill)) THEN
        RETURN false;
    END IF;
    INSERT INTO payments.bill_observation(bill_id, attempt, outcome) VALUES (p_bill, p_attempt, p_outcome)
        ON CONFLICT DO NOTHING;
    RETURN FOUND;
END;
$$;

CREATE FUNCTION payments.latest_outcome(p_bill uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    SELECT o.outcome FROM payments.bill_observation o WHERE o.bill_id = p_bill ORDER BY o.attempt DESC LIMIT 1;
$$;

-- Exactly once: the hold becomes one balanced posting. A second call sees POSTED and changes nothing.
CREATE FUNCTION payments.settle_bill(p_bill uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    b record;
BEGIN
    SELECT x.account_id INTO b FROM payments.bill x WHERE x.id = p_bill;
    IF NOT FOUND THEN RAISE EXCEPTION 'No such bill' USING ERRCODE = 'ZKNFD'; END IF;
    PERFORM pg_advisory_xact_lock(7402, hashtext(b.account_id::text));
    SELECT x.* INTO b FROM payments.bill x WHERE x.id = p_bill FOR UPDATE;
    IF b.state <> 'RESERVED' THEN RETURN b.state; END IF;
    IF payments.latest_outcome(p_bill) IS DISTINCT FROM 'SUCCESS' THEN
        RAISE EXCEPTION 'No confirmed success to settle' USING ERRCODE = 'ZKINV';
    END IF;
    INSERT INTO payments.bill_entry(bill_id, ledger_id, account_id, delta_kobo) VALUES
        (p_bill, b.ledger_id, b.account_id, -b.amount_kobo),
        (p_bill, b.ledger_id, b.biller_account, b.amount_kobo);
    -- Unusable simulated token, stable for this bill.
    UPDATE payments.bill x SET state = 'POSTED', hold = 'CONSUMED', settled_at = clock_timestamp(),
        token = 'SIM-' || upper(substr(replace(p_bill::text, '-', ''), 1, 4)) || '-'
              || upper(substr(replace(p_bill::text, '-', ''), 5, 4)) || '-'
              || upper(substr(replace(p_bill::text, '-', ''), 9, 4)) || '-NOT-VALID'
        WHERE x.id = p_bill;
    INSERT INTO payments.bill_outbox(bill_id, event_type) VALUES (p_bill, 'bill.posted');
    IF payments.posted_balance(b.ledger_id, b.account_id) - payments.active_holds(b.account_id) < 0 THEN
        RAISE EXCEPTION 'Settlement would overdraw the customer' USING ERRCODE = '23514';
    END IF;
    RETURN 'POSTED';
END;
$$;

-- Exactly once: a definitive failure frees the hold. A second call changes nothing.
CREATE FUNCTION payments.release_bill(p_bill uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    b record;
BEGIN
    SELECT x.account_id INTO b FROM payments.bill x WHERE x.id = p_bill;
    IF NOT FOUND THEN RAISE EXCEPTION 'No such bill' USING ERRCODE = 'ZKNFD'; END IF;
    PERFORM pg_advisory_xact_lock(7402, hashtext(b.account_id::text));
    SELECT x.* INTO b FROM payments.bill x WHERE x.id = p_bill FOR UPDATE;
    IF b.state <> 'RESERVED' THEN RETURN b.state; END IF;
    IF payments.latest_outcome(p_bill) IS DISTINCT FROM 'FAILED' THEN
        RAISE EXCEPTION 'No definitive failure to release' USING ERRCODE = 'ZKINV';
    END IF;
    UPDATE payments.bill x SET state = 'RELEASED', hold = 'RELEASED', reason = 'PROVIDER_FAILED',
        settled_at = clock_timestamp() WHERE x.id = p_bill;
    INSERT INTO payments.bill_outbox(bill_id, event_type) VALUES (p_bill, 'bill.released');
    RETURN 'RELEASED';
END;
$$;

-- ---- customer reads ---------------------------------------------------------------------------------
CREATE FUNCTION payments.bill_lines(v_actor uuid)
RETURNS TABLE(r_id uuid, r_state text, r_reason text, r_biller text, r_meter text, r_holder text, r_amount bigint,
              r_token text, r_created timestamptz, r_settled timestamptz)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    SELECT b.id,
           CASE b.state WHEN 'RESERVED' THEN 'PENDING' WHEN 'RELEASED' THEN 'FAILED' ELSE b.state END,
           b.reason, bl.name, b.meter, m.holder, b.amount_kobo, b.token, b.created_at, b.settled_at
    FROM payments.bill b JOIN payments.meter m ON m.number = b.meter JOIN payments.biller bl ON bl.code = m.biller
    WHERE b.customer_id = v_actor;
$$;

CREATE FUNCTION payments.bills(digest bytea, p_limit integer)
RETURNS TABLE(r_id uuid, r_state text, r_reason text, r_biller text, r_meter text, r_holder text, r_amount bigint,
              r_token text, r_created timestamptz, r_settled timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT * FROM payments.bill_lines(payments.signed_in(digest)) l
    ORDER BY l.r_created DESC, l.r_id DESC LIMIT least(greatest(p_limit, 1), 50);
$$;

CREATE FUNCTION payments.bill_receipt(digest bytea, p_bill uuid)
RETURNS TABLE(r_id uuid, r_state text, r_reason text, r_biller text, r_meter text, r_holder text, r_amount bigint,
              r_token text, r_created timestamptz, r_settled timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT * FROM payments.bill_lines(payments.signed_in(digest)) l WHERE l.r_id = p_bill;
$$;

CREATE FUNCTION payments.bill_catalogue()
RETURNS TABLE(r_meter text, r_biller text, r_holder text, r_address text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT m.number, b.name, m.holder, m.address FROM payments.meter m JOIN payments.biller b ON b.code = m.biller
    ORDER BY m.number;
$$;

-- ---- reconciliation ---------------------------------------------------------------------------------
CREATE OR REPLACE VIEW payments.ledger_issue AS
    SELECT 'UNBALANCED_POSTING'::text AS issue, p.id AS subject
    FROM payments.payment p LEFT JOIN payments.entry e ON e.payment_id = p.id
    WHERE p.state = 'POSTED' GROUP BY p.id HAVING count(e.payment_id) <> 2 OR coalesce(sum(e.delta_kobo), 0) <> 0
    UNION ALL
    SELECT 'NEGATIVE_BALANCE', a.id FROM finance.account a
    WHERE a.kind = 'CUSTOMER' AND payments.posted_balance(a.ledger_id, a.id) - payments.active_holds(a.id) < 0
    UNION ALL
    SELECT 'BILL_ENTRIES_MISMATCH', b.id FROM payments.bill b LEFT JOIN payments.bill_entry e ON e.bill_id = b.id
    GROUP BY b.id, b.state, b.amount_kobo
    HAVING (b.state = 'POSTED' AND (count(e.bill_id) <> 2 OR coalesce(sum(e.delta_kobo), 0) <> 0
                                    OR min(e.delta_kobo) <> -b.amount_kobo))
        OR (b.state <> 'POSTED' AND count(e.bill_id) <> 0);

-- ---- grants -------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION payments.active_holds(uuid), payments.create_bill_intent(bytea, text, bigint),
    payments.claim_bill(bytea, uuid, uuid, uuid), payments.lock_bill_reserve(bytea, uuid),
    payments.record_bill(bytea, uuid, uuid, uuid, text, text, integer, uuid), payments.bills_due(integer),
    payments.claim_bill_attempt(uuid, interval), payments.observe_bill(uuid, integer, text),
    payments.latest_outcome(uuid), payments.settle_bill(uuid), payments.release_bill(uuid),
    payments.bill_lines(uuid), payments.bills(bytea, integer), payments.bill_receipt(bytea, uuid),
    payments.bill_catalogue(), payments.lock_for_confirm(bytea, uuid), payments.limits(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION payments.lock_for_confirm(bytea, uuid), payments.limits(bytea),
    payments.create_bill_intent(bytea, text, bigint), payments.claim_bill(bytea, uuid, uuid, uuid),
    payments.lock_bill_reserve(bytea, uuid), payments.record_bill(bytea, uuid, uuid, uuid, text, text, integer, uuid),
    payments.bills(bytea, integer), payments.bill_receipt(bytea, uuid), payments.bill_catalogue()
    TO zk_payments_writer;
GRANT USAGE ON SCHEMA payments TO zk_bills_worker;
GRANT EXECUTE ON FUNCTION payments.bills_due(integer), payments.claim_bill_attempt(uuid, interval),
    payments.observe_bill(uuid, integer, text), payments.settle_bill(uuid), payments.release_bill(uuid)
    TO zk_bills_worker;
