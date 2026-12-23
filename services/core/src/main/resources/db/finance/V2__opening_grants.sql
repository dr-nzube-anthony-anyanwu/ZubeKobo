-- No existing wallet is credited by this migration.
ALTER TABLE finance.account
    ALTER COLUMN owner_id DROP NOT NULL,
    ADD COLUMN kind text NOT NULL DEFAULT 'CUSTOMER',
    ADD CONSTRAINT account_scope CHECK (
        (kind='CUSTOMER' AND owner_id IS NOT NULL) OR
        (kind='OPENING' AND owner_id IS NULL)
    );
CREATE UNIQUE INDEX one_opening_account ON finance.account(ledger_id) WHERE kind='OPENING';
INSERT INTO finance.account(ledger_id,kind) SELECT id,'OPENING' FROM finance.ledger;

-- The grant itself is the opening journal header.
CREATE TABLE finance.opening_grant (
    ledger_id uuid NOT NULL,
    journal_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    currency text NOT NULL DEFAULT 'NGN' CHECK (currency='NGN'),
    posted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    PRIMARY KEY (ledger_id,journal_id),
    UNIQUE (ledger_id,owner_id,currency),
    FOREIGN KEY (ledger_id,owner_id,currency) REFERENCES finance.wallet(ledger_id,owner_id,currency)
);

CREATE TABLE finance.opening_entry (
    ledger_id uuid NOT NULL,
    journal_id uuid NOT NULL,
    account_id uuid NOT NULL,
    delta_kobo bigint NOT NULL CHECK (delta_kobo IN (-10000000,10000000)),
    PRIMARY KEY (ledger_id,journal_id,delta_kobo),
    UNIQUE (ledger_id,journal_id,account_id),
    FOREIGN KEY (ledger_id,journal_id) REFERENCES finance.opening_grant(ledger_id,journal_id),
    FOREIGN KEY (ledger_id,account_id) REFERENCES finance.account(ledger_id,id)
);
CREATE INDEX opening_account_entries ON finance.opening_entry(ledger_id,account_id);

-- Only two signed slots exist. The writer cannot update or remove committed lines.
CREATE FUNCTION finance.check_opening_grant() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM finance.opening_entry e
        JOIN finance.account a ON (a.ledger_id,a.id)=(e.ledger_id,e.account_id)
        JOIN finance.wallet w ON (w.ledger_id,w.owner_id,w.currency)=(NEW.ledger_id,NEW.owner_id,NEW.currency)
        WHERE (e.ledger_id,e.journal_id)=(NEW.ledger_id,NEW.journal_id)
        HAVING count(*)=2 AND sum(e.delta_kobo)=0
           AND bool_or(a.kind='OPENING' AND e.delta_kobo=-10000000)
           AND bool_or(e.account_id=w.account_id AND e.delta_kobo=10000000)
    ) THEN
        RAISE EXCEPTION 'Invalid opening grant' USING ERRCODE='23514';
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION finance.check_opening_grant() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER balanced_opening AFTER INSERT ON finance.opening_grant
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance.check_opening_grant();

CREATE FUNCTION finance.lock_opening_accounts(customer uuid)
RETURNS TABLE(ledger_id uuid,owner_id uuid,opening_id uuid,wallet_account uuid,prior_journal uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    target_ledger uuid;
    target_owner uuid;
BEGIN
    SELECT w.ledger_id,w.owner_id,a.id,w.account_id
    INTO STRICT ledger_id,owner_id,opening_id,wallet_account
    FROM finance.wallet_owner o
    JOIN finance.wallet w ON (w.ledger_id,w.owner_id)=(o.ledger_id,o.id)
    JOIN finance.account a ON a.ledger_id=w.ledger_id AND a.kind='OPENING'
    WHERE o.customer_id=customer AND w.currency='NGN'
    FOR SHARE OF o,w;

    target_ledger := ledger_id;
    target_owner := owner_id;
    PERFORM 1 FROM finance.account a
    WHERE a.ledger_id=target_ledger AND a.id IN (opening_id,wallet_account)
    ORDER BY a.id FOR UPDATE;

    -- Fresh READ COMMITTED snapshot after a competing registration releases its locks.
    SELECT g.journal_id INTO prior_journal FROM finance.opening_grant g
    WHERE g.ledger_id=target_ledger AND g.owner_id=target_owner
      AND g.currency='NGN';
    RETURN NEXT;
END;
$$;
REVOKE ALL ON FUNCTION finance.lock_opening_accounts(uuid) FROM PUBLIC;
GRANT USAGE ON SCHEMA finance TO zk_opening_writer;
GRANT EXECUTE ON FUNCTION finance.lock_opening_accounts(uuid) TO zk_opening_writer;
GRANT INSERT (ledger_id,journal_id,owner_id) ON finance.opening_grant TO zk_opening_writer;
GRANT INSERT (ledger_id,journal_id,account_id,delta_kobo) ON finance.opening_entry TO zk_opening_writer;
