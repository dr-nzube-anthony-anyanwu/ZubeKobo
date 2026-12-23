-- Phase E. Savings goals and simulated loans on the registered ledger. Forward migration only.
-- Every money movement is one balanced pair of entries, claimed by a per-customer request key.
-- Savings and loan movements do not count towards the Verify daily payment limit (own money, separate controls).

-- ---- movements ----------------------------------------------------------------------------------------
CREATE TABLE payments.movement_claim (
    customer_id uuid NOT NULL REFERENCES identity.customer_profile(customer_id) ON DELETE RESTRICT,
    request_key uuid NOT NULL,
    fingerprint bytea NOT NULL CHECK (octet_length(fingerprint) = 32),
    movement_id uuid NOT NULL UNIQUE,
    PRIMARY KEY (customer_id, request_key)
);

CREATE TABLE payments.savings_goal (
    id uuid PRIMARY KEY,
    customer_id uuid NOT NULL REFERENCES identity.customer_profile(customer_id) ON DELETE RESTRICT,
    ledger_id uuid NOT NULL,
    account_id uuid NOT NULL,
    wallet_account uuid NOT NULL,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40 AND name = btrim(name) AND name !~ '[[:cntrl:]]'),
    target_kobo bigint NOT NULL CHECK (target_kobo BETWEEN 1 AND 100000000000),
    target_date date,
    status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    closed_at timestamptz,
    CHECK ((status = 'CLOSED') = (closed_at IS NOT NULL)),
    UNIQUE (ledger_id, account_id),
    FOREIGN KEY (ledger_id, account_id) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (ledger_id, wallet_account) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT
);
CREATE INDEX goals_by_customer ON payments.savings_goal(customer_id, created_at);

CREATE TABLE payments.loan_quote (
    id uuid PRIMARY KEY,
    customer_id uuid NOT NULL REFERENCES identity.customer_profile(customer_id) ON DELETE RESTRICT,
    ledger_id uuid NOT NULL,
    principal_kobo bigint NOT NULL CHECK (principal_kobo > 0),
    fee_kobo bigint NOT NULL CHECK (fee_kobo = 0),
    total_kobo bigint NOT NULL,
    months integer NOT NULL CHECK (months BETWEEN 1 AND 6),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz NOT NULL,
    CHECK (total_kobo = principal_kobo + fee_kobo)
);
CREATE TABLE payments.loan_quote_installment (
    quote_id uuid NOT NULL REFERENCES payments.loan_quote(id) ON DELETE RESTRICT,
    number integer NOT NULL CHECK (number >= 1),
    due_date date NOT NULL,
    amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
    PRIMARY KEY (quote_id, number)
);

CREATE TABLE payments.loan (
    id uuid PRIMARY KEY,
    customer_id uuid NOT NULL REFERENCES identity.customer_profile(customer_id) ON DELETE RESTRICT,
    quote_id uuid NOT NULL UNIQUE REFERENCES payments.loan_quote(id) ON DELETE RESTRICT,
    ledger_id uuid NOT NULL,
    account_id uuid NOT NULL,
    lender_account uuid NOT NULL,
    principal_kobo bigint NOT NULL,
    fee_kobo bigint NOT NULL,
    total_kobo bigint NOT NULL,
    months integer NOT NULL,
    status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','CLOSED')),
    accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    closed_at timestamptz,
    CHECK ((status = 'CLOSED') = (closed_at IS NOT NULL)),
    FOREIGN KEY (ledger_id, account_id) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (ledger_id, lender_account) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT
);
-- At most one outstanding loan per customer, enforced by the database itself.
CREATE UNIQUE INDEX one_active_loan ON payments.loan(customer_id) WHERE status = 'ACTIVE';

CREATE TABLE payments.loan_installment (
    loan_id uuid NOT NULL REFERENCES payments.loan(id) ON DELETE RESTRICT,
    number integer NOT NULL,
    due_date date NOT NULL,
    amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
    paid_kobo bigint NOT NULL DEFAULT 0,
    PRIMARY KEY (loan_id, number),
    CHECK (paid_kobo BETWEEN 0 AND amount_kobo)
);

CREATE TABLE payments.movement (
    id uuid PRIMARY KEY,
    customer_id uuid NOT NULL,
    request_key uuid NOT NULL,
    kind text NOT NULL CHECK (kind IN ('SAVINGS_DEPOSIT','SAVINGS_WITHDRAWAL','LOAN_DISBURSEMENT','LOAN_REPAYMENT')),
    ledger_id uuid NOT NULL,
    debit_account uuid NOT NULL,
    credit_account uuid NOT NULL,
    amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
    goal_id uuid REFERENCES payments.savings_goal(id) ON DELETE RESTRICT,
    loan_id uuid REFERENCES payments.loan(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK (debit_account <> credit_account),
    CHECK ((kind LIKE 'SAVINGS%') = (goal_id IS NOT NULL)),
    CHECK ((kind LIKE 'LOAN%') = (loan_id IS NOT NULL)),
    FOREIGN KEY (customer_id, request_key) REFERENCES payments.movement_claim(customer_id, request_key) ON DELETE RESTRICT,
    FOREIGN KEY (ledger_id, debit_account) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (ledger_id, credit_account) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT
);
CREATE INDEX movement_by_goal ON payments.movement(goal_id, created_at) WHERE goal_id IS NOT NULL;
CREATE INDEX movement_by_loan ON payments.movement(loan_id, created_at) WHERE loan_id IS NOT NULL;

CREATE TABLE payments.movement_entry (
    movement_id uuid NOT NULL REFERENCES payments.movement(id) ON DELETE RESTRICT,
    ledger_id uuid NOT NULL,
    account_id uuid NOT NULL,
    delta_kobo bigint NOT NULL CHECK (delta_kobo <> 0),
    PRIMARY KEY (movement_id, account_id),
    FOREIGN KEY (ledger_id, account_id) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT
);
CREATE INDEX movement_entry_by_account ON payments.movement_entry(ledger_id, account_id);

-- Oldest-first allocation of each repayment across installments.
CREATE TABLE payments.loan_allocation (
    movement_id uuid NOT NULL REFERENCES payments.movement(id) ON DELETE RESTRICT,
    loan_id uuid NOT NULL,
    number integer NOT NULL,
    amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
    PRIMARY KEY (movement_id, number),
    FOREIGN KEY (loan_id, number) REFERENCES payments.loan_installment(loan_id, number) ON DELETE RESTRICT
);

-- ---- balances now include movements -------------------------------------------------------------------
CREATE OR REPLACE FUNCTION payments.posted_balance(p_ledger uuid, p_account uuid) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT (coalesce((SELECT sum(o.delta_kobo) FROM finance.opening_entry o
                      WHERE o.ledger_id = p_ledger AND o.account_id = p_account), 0)
          + coalesce((SELECT sum(e.delta_kobo) FROM payments.entry e
                      WHERE e.ledger_id = p_ledger AND e.account_id = p_account), 0)
          + coalesce((SELECT sum(b.delta_kobo) FROM payments.bill_entry b
                      WHERE b.ledger_id = p_ledger AND b.account_id = p_account), 0)
          + coalesce((SELECT sum(m.delta_kobo) FROM payments.movement_entry m
                      WHERE m.ledger_id = p_ledger AND m.account_id = p_account), 0))::bigint;
$$;

-- Evidence at commit: exactly the two opposite lines, and no customer-owned account below zero.
CREATE FUNCTION payments.check_movement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    n_lines integer;
    total bigint;
    debit_kind text;
BEGIN
    SELECT count(*), coalesce(sum(e.delta_kobo), 0) INTO n_lines, total FROM payments.movement_entry e
        WHERE e.movement_id = NEW.id;
    IF n_lines <> 2 OR total <> 0
       OR NOT EXISTS (SELECT 1 FROM payments.movement_entry e WHERE e.movement_id = NEW.id
                      AND e.account_id = NEW.debit_account AND e.delta_kobo = -NEW.amount_kobo)
       OR NOT EXISTS (SELECT 1 FROM payments.movement_entry e WHERE e.movement_id = NEW.id
                      AND e.account_id = NEW.credit_account AND e.delta_kobo = NEW.amount_kobo) THEN
        RAISE EXCEPTION 'Unbalanced movement' USING ERRCODE = '23514';
    END IF;
    SELECT a.kind INTO debit_kind FROM finance.account a WHERE (a.ledger_id, a.id) = (NEW.ledger_id, NEW.debit_account);
    IF debit_kind = 'CUSTOMER' AND payments.posted_balance(NEW.ledger_id, NEW.debit_account)
                                   - payments.active_holds(NEW.debit_account) < 0 THEN
        RAISE EXCEPTION 'Movement would spend held or missing funds' USING ERRCODE = '23514';
    END IF;
    IF debit_kind = 'SAVINGS' AND payments.posted_balance(NEW.ledger_id, NEW.debit_account) < 0 THEN
        RAISE EXCEPTION 'Movement would overdraw a savings goal' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER movement_evidence AFTER INSERT ON payments.movement
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION payments.check_movement();

-- Shared helper: claim a request key for one movement. Same key and same details is a replay.
CREATE FUNCTION payments.claim_movement(p_actor uuid, p_key uuid, p_fingerprint bytea, p_movement uuid)
RETURNS TABLE(r_status text, r_movement uuid)
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    existing record;
BEGIN
    INSERT INTO payments.movement_claim(customer_id, request_key, fingerprint, movement_id)
        VALUES (p_actor, p_key, p_fingerprint, p_movement) ON CONFLICT DO NOTHING;
    IF FOUND THEN
        RETURN QUERY SELECT 'NEW'::text, p_movement;
        RETURN;
    END IF;
    SELECT c.fingerprint, c.movement_id INTO existing FROM payments.movement_claim c
        WHERE c.customer_id = p_actor AND c.request_key = p_key;
    IF FOUND AND existing.fingerprint = p_fingerprint THEN
        RETURN QUERY SELECT 'REPLAY'::text, existing.movement_id;
        RETURN;
    END IF;
    RAISE EXCEPTION 'Request key already used for something else' USING ERRCODE = 'ZKCON';
END;
$$;

CREATE FUNCTION payments.post_movement(p_id uuid, p_actor uuid, p_key uuid, p_kind text, p_ledger uuid, p_debit uuid,
                                       p_credit uuid, p_amount bigint, p_goal uuid, p_loan uuid)
RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
    INSERT INTO payments.movement(id, customer_id, request_key, kind, ledger_id, debit_account, credit_account,
                                  amount_kobo, goal_id, loan_id)
        VALUES (p_id, p_actor, p_key, p_kind, p_ledger, p_debit, p_credit, p_amount, p_goal, p_loan);
    INSERT INTO payments.movement_entry(movement_id, ledger_id, account_id, delta_kobo) VALUES
        (p_id, p_ledger, p_debit, -p_amount), (p_id, p_ledger, p_credit, p_amount);
$$;

CREATE FUNCTION payments.lagos_today() RETURNS date
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    SELECT (clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date;
$$;

-- ---- savings goals ------------------------------------------------------------------------------------
CREATE FUNCTION payments.create_goal(digest bytea, p_id uuid, p_name text, p_target bigint, p_date date)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    w record;
    v_owner uuid;
    created uuid;
BEGIN
    IF p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 1 AND 40 OR p_name ~ '[[:cntrl:]]'
       OR p_target IS NULL OR p_target < 1 OR p_target > 100000000000
       OR (p_date IS NOT NULL AND p_date <= payments.lagos_today()) THEN
        RAISE EXCEPTION 'Invalid goal' USING ERRCODE = 'ZKINV';
    END IF;
    SELECT * INTO w FROM payments.wallet_of(v_actor);
    IF NOT FOUND THEN RAISE EXCEPTION 'No wallet' USING ERRCODE = 'ZKAUT'; END IF;
    PERFORM pg_advisory_xact_lock(7403, hashtext(v_actor::text));
    IF (SELECT count(*) FROM payments.savings_goal g WHERE g.customer_id = v_actor AND g.status = 'OPEN') >= 10 THEN
        RAISE EXCEPTION 'Too many open goals' USING ERRCODE = 'ZKINV';
    END IF;
    SELECT a.owner_id INTO STRICT v_owner FROM finance.account a WHERE (a.ledger_id, a.id) = (w.w_ledger, w.w_account);
    INSERT INTO finance.account(ledger_id, owner_id, kind) VALUES (w.w_ledger, v_owner, 'SAVINGS') RETURNING id INTO created;
    INSERT INTO payments.savings_goal(id, customer_id, ledger_id, account_id, wallet_account, name, target_kobo, target_date)
        VALUES (p_id, v_actor, w.w_ledger, created, w.w_account, btrim(p_name), p_target, p_date);
END;
$$;

-- Deposit moves wallet -> goal and needs available funds (posted minus holds). Withdrawal moves goal -> wallet.
-- Both lock the wallet and goal accounts in ascending order with the same lock transfers and bills use.
CREATE FUNCTION payments.move_savings(digest bytea, p_goal uuid, p_key uuid, p_amount bigint, p_deposit boolean,
                                      p_movement uuid)
RETURNS TABLE(r_status text, r_movement uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    g record;
    claim record;
    v_kind text := CASE WHEN p_deposit THEN 'SAVINGS_DEPOSIT' ELSE 'SAVINGS_WITHDRAWAL' END;
BEGIN
    IF p_amount IS NULL OR p_amount < 1 OR p_amount > 100000000000 THEN
        RAISE EXCEPTION 'Invalid amount' USING ERRCODE = 'ZKINV';
    END IF;
    SELECT x.ledger_id, x.account_id, x.wallet_account, x.status INTO g FROM payments.savings_goal x
        WHERE x.id = p_goal AND x.customer_id = v_actor;
    IF NOT FOUND THEN RAISE EXCEPTION 'Goal not found' USING ERRCODE = 'ZKNFD'; END IF;
    SELECT * INTO claim FROM payments.claim_movement(v_actor, p_key,
        sha256(convert_to(v_kind || '|' || p_goal || '|' || p_amount, 'UTF8')), p_movement);
    IF claim.r_status = 'REPLAY' THEN
        RETURN QUERY SELECT 'REPLAY'::text, claim.r_movement;
        RETURN;
    END IF;
    PERFORM pg_advisory_xact_lock(7402, hashtext(least(g.wallet_account, g.account_id)::text));
    PERFORM pg_advisory_xact_lock(7402, hashtext(greatest(g.wallet_account, g.account_id)::text));
    SELECT x.status INTO g.status FROM payments.savings_goal x WHERE x.id = p_goal FOR UPDATE;
    IF g.status <> 'OPEN' THEN RAISE EXCEPTION 'Goal closed' USING ERRCODE = 'ZKCLS'; END IF;
    IF p_deposit THEN
        IF payments.posted_balance(g.ledger_id, g.wallet_account) - payments.active_holds(g.wallet_account) < p_amount THEN
            RAISE EXCEPTION 'Not enough available in the wallet' USING ERRCODE = 'ZKFND';
        END IF;
        PERFORM payments.post_movement(p_movement, v_actor, p_key, v_kind, g.ledger_id, g.wallet_account, g.account_id,
                                       p_amount, p_goal, NULL);
    ELSE
        IF payments.posted_balance(g.ledger_id, g.account_id) < p_amount THEN
            RAISE EXCEPTION 'Not enough in the goal' USING ERRCODE = 'ZKFND';
        END IF;
        PERFORM payments.post_movement(p_movement, v_actor, p_key, v_kind, g.ledger_id, g.account_id, g.wallet_account,
                                       p_amount, p_goal, NULL);
    END IF;
    RETURN QUERY SELECT 'NEW'::text, p_movement;
END;
$$;

-- Close only an empty goal. Nothing is moved automatically.
CREATE FUNCTION payments.close_goal(digest bytea, p_goal uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    g record;
BEGIN
    SELECT x.ledger_id, x.account_id, x.status INTO g FROM payments.savings_goal x
        WHERE x.id = p_goal AND x.customer_id = v_actor;
    IF NOT FOUND THEN RAISE EXCEPTION 'Goal not found' USING ERRCODE = 'ZKNFD'; END IF;
    PERFORM pg_advisory_xact_lock(7402, hashtext(g.account_id::text));
    SELECT x.status INTO g.status FROM payments.savings_goal x WHERE x.id = p_goal FOR UPDATE;
    IF g.status <> 'OPEN' THEN RAISE EXCEPTION 'Goal closed' USING ERRCODE = 'ZKCLS'; END IF;
    IF payments.posted_balance(g.ledger_id, g.account_id) <> 0 THEN
        RAISE EXCEPTION 'Goal is not empty' USING ERRCODE = 'ZKEMP';
    END IF;
    UPDATE payments.savings_goal x SET status = 'CLOSED', closed_at = clock_timestamp() WHERE x.id = p_goal;
END;
$$;

CREATE FUNCTION payments.goals(digest bytea)
RETURNS TABLE(r_id uuid, r_name text, r_target bigint, r_date date, r_balance bigint, r_status text, r_created timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT g.id, g.name, g.target_kobo, g.target_date, payments.posted_balance(g.ledger_id, g.account_id), g.status, g.created_at
    FROM payments.savings_goal g WHERE g.customer_id = payments.signed_in(digest)
    ORDER BY g.status DESC, g.created_at DESC;
$$;

CREATE FUNCTION payments.goal_history(digest bytea, p_goal uuid)
RETURNS TABLE(r_id uuid, r_kind text, r_amount bigint, r_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT m.id, m.kind, m.amount_kobo, m.created_at FROM payments.movement m
    JOIN payments.savings_goal g ON g.id = m.goal_id
    WHERE m.goal_id = p_goal AND g.customer_id = payments.signed_in(digest)
    ORDER BY m.created_at DESC, m.id DESC LIMIT 50;
$$;

-- ---- loans --------------------------------------------------------------------------------------------
CREATE FUNCTION payments.loan_context(digest bytea) RETURNS TABLE(r_tier text, r_active boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    WITH me AS MATERIALIZED (SELECT payments.signed_in(digest) AS id)
    SELECT t.tier, EXISTS (SELECT 1 FROM payments.loan l WHERE l.customer_id = me.id AND l.status = 'ACTIVE')
    FROM me JOIN verify.customer_tier t ON t.customer_id = me.id;
$$;

-- Stores the schedule Java computed. Re-validates its shape so a quote can only describe a sound loan.
CREATE FUNCTION payments.create_loan_quote(digest bytea, p_id uuid, p_principal bigint, p_fee bigint, p_months integer,
                                           p_dates text, p_amounts text)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    w record;
    dates date[] := string_to_array(p_dates, ',')::date[];
    amounts bigint[] := string_to_array(p_amounts, ',')::bigint[];
    expiry timestamptz := clock_timestamp() + interval '10 minutes';
BEGIN
    IF p_fee <> 0 OR array_length(dates, 1) IS DISTINCT FROM p_months OR array_length(amounts, 1) IS DISTINCT FROM p_months
       OR (SELECT sum(a) FROM unnest(amounts) a) IS DISTINCT FROM p_principal + p_fee
       OR (SELECT min(a) FROM unnest(amounts) a) < 1
       OR dates[1] <= payments.lagos_today()
       OR EXISTS (SELECT 1 FROM generate_subscripts(dates, 1) i WHERE i > 1 AND dates[i] <= dates[i - 1]) THEN
        RAISE EXCEPTION 'Invalid loan schedule' USING ERRCODE = 'ZKINV';
    END IF;
    SELECT * INTO w FROM payments.wallet_of(v_actor);
    INSERT INTO payments.loan_quote(id, customer_id, ledger_id, principal_kobo, fee_kobo, total_kobo, months, expires_at)
        VALUES (p_id, v_actor, w.w_ledger, p_principal, p_fee, p_principal + p_fee, p_months, expiry);
    INSERT INTO payments.loan_quote_installment(quote_id, number, due_date, amount_kobo)
        SELECT p_id, i, dates[i], amounts[i] FROM generate_subscripts(dates, 1) i;
    RETURN expiry;
END;
$$;

-- Accept once: one loan per quote, one active loan per customer, one disbursement. Tier is re-checked here.
CREATE FUNCTION payments.accept_loan(digest bytea, p_quote uuid, p_key uuid, p_loan uuid, p_movement uuid)
RETURNS TABLE(r_status text, r_loan uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    q record;
    claim record;
    w record;
    lender uuid;
    current_tier text;
BEGIN
    SELECT x.* INTO q FROM payments.loan_quote x WHERE x.id = p_quote AND x.customer_id = v_actor;
    IF NOT FOUND THEN RAISE EXCEPTION 'Quote not found' USING ERRCODE = 'ZKNFD'; END IF;
    SELECT * INTO claim FROM payments.claim_movement(v_actor, p_key,
        sha256(convert_to('LOAN_ACCEPT|' || p_quote, 'UTF8')), p_movement);
    IF claim.r_status = 'REPLAY' THEN
        RETURN QUERY SELECT 'REPLAY'::text, m.loan_id FROM payments.movement m WHERE m.id = claim.r_movement;
        RETURN;
    END IF;
    PERFORM pg_advisory_xact_lock(7403, hashtext(v_actor::text));
    IF q.expires_at <= clock_timestamp() THEN RAISE EXCEPTION 'Quote expired' USING ERRCODE = 'ZKEXP'; END IF;
    IF EXISTS (SELECT 1 FROM payments.loan l WHERE l.quote_id = p_quote) THEN
        RAISE EXCEPTION 'Quote already accepted' USING ERRCODE = 'ZKCON';
    END IF;
    IF EXISTS (SELECT 1 FROM payments.loan l WHERE l.customer_id = v_actor AND l.status = 'ACTIVE') THEN
        RAISE EXCEPTION 'A loan is already outstanding' USING ERRCODE = 'ZKOUT';
    END IF;
    SELECT t.tier INTO STRICT current_tier FROM verify.customer_tier t WHERE t.customer_id = v_actor;
    IF current_tier NOT IN ('TIER_2','TIER_3') THEN RAISE EXCEPTION 'Tier 2 required' USING ERRCODE = 'ZKTIR'; END IF;
    SELECT * INTO w FROM payments.wallet_of(v_actor);
    SELECT a.id INTO STRICT lender FROM finance.account a WHERE a.ledger_id = w.w_ledger AND a.kind = 'LENDER';
    PERFORM pg_advisory_xact_lock(7402, hashtext(w.w_account::text));
    INSERT INTO payments.loan(id, customer_id, quote_id, ledger_id, account_id, lender_account, principal_kobo, fee_kobo,
                              total_kobo, months)
        VALUES (p_loan, v_actor, p_quote, w.w_ledger, w.w_account, lender, q.principal_kobo, q.fee_kobo, q.total_kobo, q.months);
    INSERT INTO payments.loan_installment(loan_id, number, due_date, amount_kobo)
        SELECT p_loan, i.number, i.due_date, i.amount_kobo FROM payments.loan_quote_installment i WHERE i.quote_id = p_quote;
    PERFORM payments.post_movement(p_movement, v_actor, p_key, 'LOAN_DISBURSEMENT', w.w_ledger, lender, w.w_account,
                                   q.principal_kobo, NULL, p_loan);
    RETURN QUERY SELECT 'NEW'::text, p_loan;
END;
$$;

-- Repay: wallet -> lender, allocated to the oldest unpaid installment first. Never more than is owed.
CREATE FUNCTION payments.repay_loan(digest bytea, p_loan uuid, p_key uuid, p_amount bigint, p_movement uuid)
RETURNS TABLE(r_status text, r_movement uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    l record;
    claim record;
    owed bigint;
    remaining bigint := p_amount;
    inst record;
    part bigint;
BEGIN
    IF p_amount IS NULL OR p_amount < 1 THEN RAISE EXCEPTION 'Invalid amount' USING ERRCODE = 'ZKINV'; END IF;
    SELECT x.ledger_id, x.account_id, x.lender_account INTO l FROM payments.loan x
        WHERE x.id = p_loan AND x.customer_id = v_actor;
    IF NOT FOUND THEN RAISE EXCEPTION 'Loan not found' USING ERRCODE = 'ZKNFD'; END IF;
    SELECT * INTO claim FROM payments.claim_movement(v_actor, p_key,
        sha256(convert_to('LOAN_REPAYMENT|' || p_loan || '|' || p_amount, 'UTF8')), p_movement);
    IF claim.r_status = 'REPLAY' THEN
        RETURN QUERY SELECT 'REPLAY'::text, claim.r_movement;
        RETURN;
    END IF;
    PERFORM pg_advisory_xact_lock(7402, hashtext(l.account_id::text));
    PERFORM 1 FROM payments.loan x WHERE x.id = p_loan AND x.status = 'ACTIVE' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Loan is closed' USING ERRCODE = 'ZKCLS'; END IF;
    SELECT sum(i.amount_kobo - i.paid_kobo) INTO owed FROM payments.loan_installment i WHERE i.loan_id = p_loan;
    IF p_amount > owed THEN RAISE EXCEPTION 'More than is owed' USING ERRCODE = 'ZKOVR'; END IF;
    IF payments.posted_balance(l.ledger_id, l.account_id) - payments.active_holds(l.account_id) < p_amount THEN
        RAISE EXCEPTION 'Not enough available in the wallet' USING ERRCODE = 'ZKFND';
    END IF;
    PERFORM payments.post_movement(p_movement, v_actor, p_key, 'LOAN_REPAYMENT', l.ledger_id, l.account_id,
                                   l.lender_account, p_amount, NULL, p_loan);
    FOR inst IN SELECT i.number, i.amount_kobo - i.paid_kobo AS due FROM payments.loan_installment i
                WHERE i.loan_id = p_loan AND i.paid_kobo < i.amount_kobo ORDER BY i.number FOR UPDATE LOOP
        EXIT WHEN remaining = 0;
        part := least(remaining, inst.due);
        UPDATE payments.loan_installment i SET paid_kobo = i.paid_kobo + part
            WHERE i.loan_id = p_loan AND i.number = inst.number;
        INSERT INTO payments.loan_allocation(movement_id, loan_id, number, amount_kobo)
            VALUES (p_movement, p_loan, inst.number, part);
        remaining := remaining - part;
    END LOOP;
    IF owed - p_amount = 0 THEN
        UPDATE payments.loan x SET status = 'CLOSED', closed_at = clock_timestamp() WHERE x.id = p_loan;
    END IF;
    RETURN QUERY SELECT 'NEW'::text, p_movement;
END;
$$;

-- The caller's loans with each installment's state in the Lagos calendar.
CREATE FUNCTION payments.loans(digest bytea)
RETURNS TABLE(r_loan uuid, r_status text, r_principal bigint, r_total bigint, r_months integer, r_accepted timestamptz,
              r_closed timestamptz, r_number integer, r_due date, r_amount bigint, r_paid bigint, r_state text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT l.id, l.status, l.principal_kobo, l.total_kobo, l.months, l.accepted_at, l.closed_at,
           i.number, i.due_date, i.amount_kobo, i.paid_kobo,
           CASE WHEN i.paid_kobo = i.amount_kobo THEN 'PAID'
                WHEN i.due_date < payments.lagos_today() THEN 'OVERDUE'
                WHEN i.due_date = payments.lagos_today() THEN 'DUE'
                ELSE 'UPCOMING' END
    FROM payments.loan l JOIN payments.loan_installment i ON i.loan_id = l.id
    WHERE l.customer_id = payments.signed_in(digest)
    ORDER BY l.accepted_at DESC, i.number;
$$;

CREATE FUNCTION payments.quote_installments(digest bytea, p_quote uuid)
RETURNS TABLE(r_number integer, r_due date, r_amount bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT i.number, i.due_date, i.amount_kobo FROM payments.loan_quote_installment i
    JOIN payments.loan_quote q ON q.id = i.quote_id
    WHERE i.quote_id = p_quote AND q.customer_id = payments.signed_in(digest) ORDER BY i.number;
$$;

-- ---- reconciliation -----------------------------------------------------------------------------------
CREATE OR REPLACE VIEW payments.ledger_issue AS
    SELECT 'UNBALANCED_POSTING'::text AS issue, p.id AS subject
    FROM payments.payment p LEFT JOIN payments.entry e ON e.payment_id = p.id
    WHERE p.state = 'POSTED' GROUP BY p.id HAVING count(e.payment_id) <> 2 OR coalesce(sum(e.delta_kobo), 0) <> 0
    UNION ALL
    SELECT 'NEGATIVE_BALANCE', a.id FROM finance.account a
    WHERE (a.kind = 'CUSTOMER' AND payments.posted_balance(a.ledger_id, a.id) - payments.active_holds(a.id) < 0)
       OR (a.kind = 'SAVINGS' AND payments.posted_balance(a.ledger_id, a.id) < 0)
    UNION ALL
    SELECT 'BILL_ENTRIES_MISMATCH', b.id FROM payments.bill b LEFT JOIN payments.bill_entry e ON e.bill_id = b.id
    GROUP BY b.id, b.state, b.amount_kobo
    HAVING (b.state = 'POSTED' AND (count(e.bill_id) <> 2 OR coalesce(sum(e.delta_kobo), 0) <> 0
                                    OR min(e.delta_kobo) <> -b.amount_kobo))
        OR (b.state <> 'POSTED' AND count(e.bill_id) <> 0)
    UNION ALL
    SELECT 'UNBALANCED_MOVEMENT', m.id FROM payments.movement m LEFT JOIN payments.movement_entry e ON e.movement_id = m.id
    GROUP BY m.id HAVING count(e.movement_id) <> 2 OR coalesce(sum(e.delta_kobo), 0) <> 0
    UNION ALL
    SELECT 'LOAN_ALLOCATION_MISMATCH', l.id FROM payments.loan l
    WHERE (SELECT coalesce(sum(i.paid_kobo), 0) FROM payments.loan_installment i WHERE i.loan_id = l.id)
       <> (SELECT coalesce(sum(m.amount_kobo), 0) FROM payments.movement m WHERE m.loan_id = l.id AND m.kind = 'LOAN_REPAYMENT')
       OR (l.status = 'CLOSED') <> NOT EXISTS (SELECT 1 FROM payments.loan_installment i
                                                WHERE i.loan_id = l.id AND i.paid_kobo < i.amount_kobo);

-- ---- grants -------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION payments.check_movement(), payments.claim_movement(uuid, uuid, bytea, uuid),
    payments.post_movement(uuid, uuid, uuid, text, uuid, uuid, uuid, bigint, uuid, uuid), payments.lagos_today(),
    payments.create_goal(bytea, uuid, text, bigint, date), payments.move_savings(bytea, uuid, uuid, bigint, boolean, uuid),
    payments.close_goal(bytea, uuid), payments.goals(bytea), payments.goal_history(bytea, uuid),
    payments.loan_context(bytea), payments.create_loan_quote(bytea, uuid, bigint, bigint, integer, text, text),
    payments.accept_loan(bytea, uuid, uuid, uuid, uuid), payments.repay_loan(bytea, uuid, uuid, bigint, uuid),
    payments.loans(bytea), payments.quote_installments(bytea, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION payments.create_goal(bytea, uuid, text, bigint, date),
    payments.move_savings(bytea, uuid, uuid, bigint, boolean, uuid), payments.close_goal(bytea, uuid),
    payments.goals(bytea), payments.goal_history(bytea, uuid), payments.loan_context(bytea),
    payments.create_loan_quote(bytea, uuid, bigint, bigint, integer, text, text),
    payments.accept_loan(bytea, uuid, uuid, uuid, uuid), payments.repay_loan(bytea, uuid, uuid, bigint, uuid),
    payments.loans(bytea), payments.quote_installments(bytea, uuid) TO zk_payments_writer;
