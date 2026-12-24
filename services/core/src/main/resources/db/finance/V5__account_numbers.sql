-- Phase H: one ten-digit account number per registered primary NGN wallet (finance.wallet holds only
-- those; savings, loan, biller and lender accounts are finance.account rows and get none). A public
-- routing alias inside this simulation only: it proves nothing and grants nothing. Stored as text,
-- never as a number, so leading zeros survive. Assigned once, never changed, never reused.
CREATE TABLE finance.account_number (
    ledger_id uuid NOT NULL,
    account_id uuid NOT NULL,
    number text COLLATE "C" NOT NULL UNIQUE CHECK (number ~ '^[0-9]{10}$'),
    assigned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (ledger_id, account_id),
    FOREIGN KEY (ledger_id, account_id) REFERENCES finance.wallet(ledger_id, account_id) ON DELETE RESTRICT
);

CREATE FUNCTION finance.account_number_is_permanent() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    RAISE EXCEPTION 'Account numbers are permanent' USING ERRCODE = 'ZKIMM';
END;
$$;
CREATE TRIGGER account_number_is_permanent BEFORE UPDATE OR DELETE ON finance.account_number
    FOR EACH ROW EXECUTE FUNCTION finance.account_number_is_permanent();
CREATE TRIGGER account_number_not_truncated BEFORE TRUNCATE ON finance.account_number
    FOR EACH STATEMENT EXECUTE FUNCTION finance.account_number_is_permanent();

-- Ten random decimal digits from 60 random bits of a version 4 UUID (the last 15 hex digits carry no
-- version or variant bits). Independent of phone, BVN, NIN, username and any sequence.
CREATE FUNCTION finance.random_account_number() RETURNS text
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
    SELECT lpad(((('x' || right(replace(gen_random_uuid()::text, '-', ''), 15))::bit(60)::bigint)
                 % 10000000000)::text, 10, '0');
$$;

-- Returns the wallet's number, assigning one if it has none. PostgreSQL enforces uniqueness: a number
-- already taken, or a concurrent assignment to the same wallet, makes the insert do nothing and the
-- loop look again. Any other error (unknown wallet, bad digits) is raised, never retried. After
-- twenty taken numbers it fails cleanly, which rolls back the whole registration.
CREATE FUNCTION finance.assign_account_number(p_ledger uuid, p_account uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_number text;
BEGIN
    FOR attempt IN 1..20 LOOP
        SELECT n.number INTO v_number FROM finance.account_number n
            WHERE n.ledger_id = p_ledger AND n.account_id = p_account;
        IF FOUND THEN RETURN v_number; END IF;
        v_number := NULL;
        INSERT INTO finance.account_number(ledger_id, account_id, number)
            VALUES (p_ledger, p_account, finance.random_account_number())
            ON CONFLICT DO NOTHING
            RETURNING number INTO v_number;
        IF v_number IS NOT NULL THEN RETURN v_number; END IF;
    END LOOP;
    RAISE EXCEPTION 'No account number available' USING ERRCODE = 'ZKNUM';
END;
$$;

-- Every new wallet is numbered inside the transaction that creates it (registration), so there is
-- never a wallet without a number and a failure leaves no partial account or opening grant.
CREATE FUNCTION finance.number_new_wallet() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    PERFORM finance.assign_account_number(NEW.ledger_id, NEW.account_id);
    RETURN NULL;
END;
$$;
CREATE TRIGGER number_new_wallet AFTER INSERT ON finance.wallet
    FOR EACH ROW EXECUTE FUNCTION finance.number_new_wallet();

-- Numbers existing wallets that have none, at most p_batch per call, and returns how many it numbered.
-- Repeatable: a second run numbers nothing. Never touches balances, journals or references.
CREATE FUNCTION finance.backfill_account_numbers(p_batch integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    w record;
    numbered integer := 0;
BEGIN
    FOR w IN SELECT x.ledger_id, x.account_id FROM finance.wallet x
             WHERE NOT EXISTS (SELECT 1 FROM finance.account_number n
                               WHERE n.ledger_id = x.ledger_id AND n.account_id = x.account_id)
             ORDER BY x.ledger_id, x.account_id
             LIMIT greatest(p_batch, 1)
    LOOP
        PERFORM finance.assign_account_number(w.ledger_id, w.account_id);
        numbered := numbered + 1;
    END LOOP;
    RETURN numbered;
END;
$$;

DO $$
BEGIN
    WHILE finance.backfill_account_numbers(500) > 0 LOOP END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION finance.random_account_number(), finance.assign_account_number(uuid, uuid),
    finance.number_new_wallet(), finance.backfill_account_numbers(integer),
    finance.account_number_is_permanent() FROM PUBLIC;
