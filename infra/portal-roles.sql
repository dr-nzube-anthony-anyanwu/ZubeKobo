-- Privileged prerequisite for the portal read history, after identity V6 and finance V2.
-- The owner reads only the columns a signed-in customer may see about themselves.
BEGIN;
CREATE ROLE zk_portal_owner NOLOGIN;
CREATE ROLE zk_portal_reader NOLOGIN;
CREATE SCHEMA portal AUTHORIZATION zk_portal_owner;
REVOKE ALL ON SCHEMA portal FROM PUBLIC;
GRANT USAGE ON SCHEMA identity, finance TO zk_portal_owner;
GRANT EXECUTE ON FUNCTION identity.session_actor(bytea) TO zk_portal_owner;
GRANT SELECT (customer_id, username, display_name) ON identity.customer_profile TO zk_portal_owner;
GRANT SELECT (ledger_id, id, customer_id) ON finance.wallet_owner TO zk_portal_owner;
GRANT SELECT (ledger_id, owner_id, account_id, currency, reference) ON finance.wallet TO zk_portal_owner;
GRANT SELECT (ledger_id, account_id, delta_kobo) ON finance.opening_entry TO zk_portal_owner;
COMMIT;
