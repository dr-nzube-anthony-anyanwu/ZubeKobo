-- Separate portal history. Read-only views for a signed-in customer. Run as zk_portal_owner.
-- The session digest is resolved here, so a caller can only ever read the wallet of a live login.
-- P2 adds transfer entries to the balance. Today only the opening grant exists.
CREATE FUNCTION portal.customer_self(digest bytea)
RETURNS TABLE(username text, display_name text, wallet_reference text, currency text, posted_kobo bigint)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    WITH actor AS MATERIALIZED (SELECT identity.session_actor(digest) AS id)
    SELECT p.username, p.display_name, w.reference, w.currency,
           coalesce((SELECT sum(e.delta_kobo) FROM finance.opening_entry e
                     WHERE (e.ledger_id, e.account_id) = (w.ledger_id, w.account_id)), 0)::bigint
    FROM actor a
    JOIN identity.customer_profile p ON p.customer_id = a.id
    JOIN finance.wallet_owner o ON o.customer_id = p.customer_id
    JOIN finance.wallet w ON (w.ledger_id, w.owner_id) = (o.ledger_id, o.id) AND w.currency = 'NGN';
$$;
REVOKE ALL ON FUNCTION portal.customer_self(bytea) FROM PUBLIC;
GRANT USAGE ON SCHEMA portal TO zk_portal_reader;
GRANT EXECUTE ON FUNCTION portal.customer_self(bytea) TO zk_portal_reader;
