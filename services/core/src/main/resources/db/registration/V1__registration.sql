-- Dedicated history. Request identity never depends on credentials.
CREATE TABLE registration.request (
    request_id uuid PRIMARY KEY,
    fingerprint bytea NOT NULL CHECK (octet_length(fingerprint)=32),
    received_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE TABLE registration.audit (
    request_id uuid PRIMARY KEY REFERENCES registration.request(request_id),
    customer_id uuid NOT NULL UNIQUE REFERENCES identity.customer_profile(customer_id),
    ledger_id uuid NOT NULL,
    journal_id uuid NOT NULL,
    action text NOT NULL DEFAULT 'REGISTERED' CHECK (action='REGISTERED'),
    occurred_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    UNIQUE (ledger_id,journal_id),
    FOREIGN KEY (ledger_id,journal_id) REFERENCES finance.opening_grant(ledger_id,journal_id)
);

CREATE TABLE registration.outbox (
    event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    request_id uuid NOT NULL UNIQUE REFERENCES registration.audit(request_id),
    event_type text NOT NULL DEFAULT 'CUSTOMER_REGISTERED' CHECK (event_type='CUSTOMER_REGISTERED'),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

-- A duplicate username retains its request binding but no second customer.
CREATE FUNCTION registration.begin_profile(request_key uuid, new_id uuid, raw_name text, display text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    normalized text := lower(btrim(raw_name, E' \t\n\r\f\013') COLLATE "C");
    binding bytea := sha256(convert_to(jsonb_build_array(normalized,btrim(display))::text,'UTF8'));
    violated text;
BEGIN
    INSERT INTO registration.request(request_id,fingerprint) VALUES(request_key,binding)
        ON CONFLICT (request_id) DO NOTHING;
    IF NOT FOUND THEN
        IF EXISTS (SELECT 1 FROM registration.request WHERE request_id=request_key AND fingerprint=binding) THEN
            RETURN 'REPLAY';
        END IF;
        RETURN 'CONFLICT';
    END IF;
    BEGIN
        PERFORM identity.create_profile(new_id,normalized,display);
    EXCEPTION WHEN unique_violation THEN
        GET STACKED DIAGNOSTICS violated = CONSTRAINT_NAME;
        IF violated <> 'customer_profile_username_key' THEN RAISE; END IF;
        RETURN 'DUPLICATE';
    END;
    RETURN 'CREATED';
END;
$$;
REVOKE ALL ON FUNCTION registration.begin_profile(uuid,uuid,text,text) FROM PUBLIC;
GRANT USAGE ON SCHEMA registration TO zk_registration_writer;
GRANT EXECUTE ON FUNCTION registration.begin_profile(uuid,uuid,text,text) TO zk_registration_writer;
GRANT INSERT (request_id,customer_id,ledger_id,journal_id) ON registration.audit TO zk_registration_writer;
GRANT INSERT (request_id) ON registration.outbox TO zk_registration_writer;
