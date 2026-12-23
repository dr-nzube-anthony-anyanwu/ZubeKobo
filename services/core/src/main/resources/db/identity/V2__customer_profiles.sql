-- Opt-in identity history only. Leave V1 customers and logins untouched.
CREATE TABLE identity.customer_profile (
    customer_id uuid PRIMARY KEY REFERENCES identity.customer(id) ON DELETE RESTRICT,
    username text COLLATE "C" NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{3,32}$'),
    display_name text NOT NULL CHECK (
        char_length(display_name) BETWEEN 1 AND 60
        AND display_name = btrim(display_name)
        AND display_name !~ '[[:cntrl:]]'
        AND display_name ~ '[^[:space:]]'
    )
);

-- One statement inside the caller's transaction. A uniqueness failure also
-- rolls back the new customer. Never look up or return a conflicting owner.
CREATE FUNCTION identity.create_profile(new_id uuid, raw_username text, fictional_name text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = pg_catalog, pg_temp AS $$
    WITH created AS (
        INSERT INTO identity.customer(id) VALUES(new_id) RETURNING id
    )
    INSERT INTO identity.customer_profile(customer_id, username, display_name)
    SELECT id, lower(btrim(raw_username, E' \t\n\r\f\013') COLLATE "C"), btrim(fictional_name)
    FROM created;
$$;
REVOKE ALL ON FUNCTION identity.create_profile(uuid, text, text) FROM PUBLIC;
