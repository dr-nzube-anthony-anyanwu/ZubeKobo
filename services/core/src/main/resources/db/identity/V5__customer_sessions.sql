-- Separate identity history. Legacy login rows have no verified version and cannot resume.
ALTER TABLE identity.customer ADD COLUMN auth_version uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE identity.login_session ADD COLUMN auth_version uuid;

CREATE FUNCTION identity.rotate_login_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    NEW.auth_version := gen_random_uuid();
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION identity.rotate_login_version() FROM PUBLIC;
CREATE TRIGGER rotate_on_status BEFORE UPDATE OF login_enabled ON identity.customer
    FOR EACH ROW WHEN (OLD.login_enabled IS DISTINCT FROM NEW.login_enabled)
    EXECUTE FUNCTION identity.rotate_login_version();

-- All credential changes serialize with issuance on the customer row.
CREATE FUNCTION identity.credential_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        UPDATE identity.customer SET auth_version=gen_random_uuid() WHERE id=OLD.customer_id;
    ELSE
        IF TG_OP='UPDATE' AND NEW.customer_id<>OLD.customer_id THEN
            RAISE EXCEPTION 'Credential owner is immutable' USING ERRCODE='23514';
        END IF;
        UPDATE identity.customer SET auth_version=gen_random_uuid() WHERE id=NEW.customer_id;
    END IF;
    RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION identity.credential_changed() FROM PUBLIC;
CREATE TRIGGER rotate_on_credential AFTER INSERT OR UPDATE OR DELETE ON identity.customer_credential
    FOR EACH ROW EXECUTE FUNCTION identity.credential_changed();

CREATE FUNCTION identity.login_candidate(normalized_username text)
RETURNS TABLE(customer_id uuid, password_hash text, auth_version uuid)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT k.customer_id,k.password_hash,c.auth_version
    FROM identity.login_credential(normalized_username) k
    JOIN identity.customer c ON c.id=k.customer_id;
$$;

CREATE FUNCTION identity.issue_session(actor uuid, verified_version uuid, digest bytea)
RETURNS TABLE(idle_until timestamptz, absolute_until timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    issued timestamptz;
BEGIN
    PERFORM 1 FROM identity.customer c
      WHERE c.id=actor AND c.login_enabled AND c.auth_version=verified_version
      FOR SHARE;
    IF NOT FOUND THEN RETURN; END IF;
    issued := clock_timestamp();
    idle_until := issued + interval '30 minutes';
    absolute_until := issued + interval '12 hours';
    INSERT INTO identity.login_session(customer_id,token_hash,auth_version,issued_at,idle_until,absolute_until)
        VALUES(actor,digest,verified_version,issued,idle_until,absolute_until);
    RETURN NEXT;
END;
$$;

CREATE FUNCTION identity.session_actor(digest bytea) RETURNS uuid
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT c.id FROM identity.login_session s JOIN identity.customer c ON c.id=s.customer_id
    WHERE s.token_hash=digest AND c.login_enabled AND c.auth_version=s.auth_version
      AND s.revoked_at IS NULL AND s.issued_at<=statement_timestamp()
      AND s.idle_until>statement_timestamp() AND s.absolute_until>statement_timestamp();
$$;
REVOKE ALL ON FUNCTION identity.login_candidate(text),identity.issue_session(uuid,uuid,bytea),
    identity.session_actor(bytea) FROM PUBLIC;
