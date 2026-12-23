-- Privileged prerequisite for the registered payments history, after finance V2 and verify V1.
-- The owner reads only what transfers need. The writer inserts decisions through column grants.
BEGIN;
CREATE ROLE zk_payments_owner NOLOGIN;
CREATE ROLE zk_payments_writer NOLOGIN;
CREATE SCHEMA payments AUTHORIZATION zk_payments_owner;
REVOKE ALL ON SCHEMA payments FROM PUBLIC;
GRANT USAGE ON SCHEMA identity, finance, verify TO zk_payments_owner;
GRANT EXECUTE ON FUNCTION identity.session_actor(bytea) TO zk_payments_owner;
GRANT SELECT (customer_id, display_name), REFERENCES (customer_id) ON identity.customer_profile TO zk_payments_owner;
GRANT SELECT (ledger_id, id, customer_id) ON finance.wallet_owner TO zk_payments_owner;
GRANT SELECT (ledger_id, owner_id, account_id, currency, reference) ON finance.wallet TO zk_payments_owner;
GRANT SELECT (ledger_id, id, owner_id, kind), REFERENCES (ledger_id, id) ON finance.account TO zk_payments_owner;
GRANT SELECT (ledger_id, account_id, delta_kobo) ON finance.opening_entry TO zk_payments_owner;
GRANT SELECT (customer_id, tier, version) ON verify.customer_tier TO zk_payments_owner;
GRANT SELECT ON verify.limit_policy TO zk_payments_owner;
COMMIT;
