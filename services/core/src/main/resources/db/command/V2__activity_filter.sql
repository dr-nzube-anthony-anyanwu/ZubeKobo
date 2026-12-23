-- Phase G. Masked activity gains a type filter. V1 stays as applied; the old signature is replaced.
DROP FUNCTION command.activity(bytea, timestamptz, integer);

CREATE FUNCTION command.activity(digest bytea, p_before timestamptz, p_group text, p_limit integer)
RETURNS TABLE(r_at timestamptz, r_kind text, r_customer text, r_amount_kobo bigint, r_detail text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    PERFORM command.require(digest, 'OVERVIEW_READ', false);
    IF p_group IS NOT NULL AND p_group NOT IN ('CUSTOMERS','TRANSFERS','BILLS','SAVINGS','LOANS','VERIFICATION') THEN
        RAISE EXCEPTION 'Unknown group' USING ERRCODE = 'ZKINV';
    END IF;
    RETURN QUERY
    SELECT a.at, a.kind, command.mask(p.username), a.amount, a.detail
    FROM (
        SELECT c.created_at AS at, 'CUSTOMER_JOINED'::text AS kind, c.id AS customer, NULL::bigint AS amount,
               NULL::text AS detail, 'CUSTOMERS'::text AS grp FROM identity.customer c
        UNION ALL SELECT x.decided_at, 'TRANSFER_' || x.state, x.customer_id, x.amount_kobo, NULL, 'TRANSFERS'
                  FROM payments.payment x
        UNION ALL SELECT coalesce(b.settled_at, b.created_at), 'BILL_' || b.state, b.customer_id, b.amount_kobo, NULL,
                         'BILLS' FROM payments.bill b
        UNION ALL SELECT m.created_at, m.kind, m.customer_id, m.amount_kobo, NULL,
                         CASE WHEN m.kind LIKE 'LOAN%' THEN 'LOANS' ELSE 'SAVINGS' END FROM payments.movement m
        UNION ALL SELECT e.occurred_at, 'VERIFY_' || e.kind, e.customer_id, NULL,
                         e.to_tier || coalesce(' ' || e.reason, ''), 'VERIFICATION'
                  FROM verify.event e WHERE e.kind IN ('IN_REVIEW','APPROVED','REJECTED')
    ) a JOIN identity.customer_profile p ON p.customer_id = a.customer
    WHERE (p_before IS NULL OR a.at < p_before) AND (p_group IS NULL OR a.grp = p_group)
    ORDER BY a.at DESC
    LIMIT least(greatest(coalesce(p_limit, 20), 1), 50);
END;
$$;
REVOKE ALL ON FUNCTION command.activity(bytea, timestamptz, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION command.activity(bytea, timestamptz, text, integer) TO zk_command_staff;
