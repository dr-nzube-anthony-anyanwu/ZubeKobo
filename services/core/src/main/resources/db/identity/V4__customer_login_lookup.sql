-- Enrolled profiles stay eligible unless disabled. No credential or session is created.
ALTER TABLE identity.customer ADD COLUMN login_enabled boolean NOT NULL DEFAULT true;

CREATE FUNCTION identity.login_credential(normalized_username text)
RETURNS TABLE(customer_id uuid, password_hash text)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT p.customer_id, k.password_hash
    FROM identity.customer_profile p
    JOIN identity.customer c ON c.id=p.customer_id
    JOIN identity.customer_credential k ON k.customer_id=p.customer_id
    WHERE p.username=normalized_username COLLATE "C" AND c.login_enabled;
$$;
REVOKE ALL ON FUNCTION identity.login_credential(text) FROM PUBLIC;
