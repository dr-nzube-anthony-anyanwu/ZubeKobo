-- Existing profiles remain without credentials until explicitly enrolled.
CREATE TABLE identity.customer_credential (
    customer_id uuid PRIMARY KEY REFERENCES identity.customer_profile(customer_id) ON DELETE RESTRICT,
    password_hash text COLLATE "C" NOT NULL CHECK (
        password_hash ~ '^[$]argon2id[$]v=19[$]m=19456,t=2,p=1[$][A-Za-z0-9+/]{22}[$][A-Za-z0-9+/]{43}$'
    ),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE FUNCTION identity.credential_for(customer uuid) RETURNS text
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT password_hash FROM identity.customer_credential WHERE customer_id = customer;
$$;
REVOKE ALL ON FUNCTION identity.credential_for(uuid) FROM PUBLIC;
