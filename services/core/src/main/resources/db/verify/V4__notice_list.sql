-- Phase G. The caller's recent verification notices, read and unread, for the inbox. V1–V3 stay as applied.
CREATE FUNCTION verify.notices(digest bytea)
RETURNS TABLE(r_id uuid, r_outcome text, r_tier text, r_reason text, r_at timestamptz, r_read boolean)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT n.id, n.outcome, n.tier, n.reason, n.created_at, n.read_at IS NOT NULL
    FROM verify.notice n
    WHERE n.customer_id = identity.session_actor(digest)
    ORDER BY n.created_at DESC, n.id DESC
    LIMIT 50;
$$;
REVOKE ALL ON FUNCTION verify.notices(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION verify.notices(bytea) TO zk_verify_customer;
