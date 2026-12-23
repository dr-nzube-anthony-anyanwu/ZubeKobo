-- Forward change to the portal read: the posted balance now includes registered transfers.
-- Same signature and grants as V1. V1 stays unchanged in history.
CREATE OR REPLACE FUNCTION portal.customer_self(digest bytea)
RETURNS TABLE(username text, display_name text, wallet_reference text, currency text, posted_kobo bigint)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    WITH actor AS MATERIALIZED (SELECT identity.session_actor(digest) AS id)
    SELECT p.username, p.display_name, w.reference, w.currency, payments.posted_balance(w.ledger_id, w.account_id)
    FROM actor a
    JOIN identity.customer_profile p ON p.customer_id = a.id
    JOIN finance.wallet_owner o ON o.customer_id = p.customer_id
    JOIN finance.wallet w ON (w.ledger_id, w.owner_id) = (o.ledger_id, o.id) AND w.currency = 'NGN';
$$;
