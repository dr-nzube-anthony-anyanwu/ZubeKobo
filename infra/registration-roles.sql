-- Opt-in after identity V3, credential roles and finance V2. No application login.
BEGIN;
CREATE ROLE zk_registration_owner NOLOGIN;
CREATE ROLE zk_registration_writer NOLOGIN;
CREATE SCHEMA registration AUTHORIZATION zk_registration_owner;
REVOKE ALL ON SCHEMA registration FROM PUBLIC;

GRANT USAGE ON SCHEMA identity, finance TO zk_registration_owner;
GRANT EXECUTE ON FUNCTION identity.create_profile(uuid,text,text) TO zk_registration_owner;
GRANT INSERT (id), SELECT (id) ON identity.customer TO zk_registration_owner;
GRANT INSERT (customer_id,username,display_name), REFERENCES (customer_id)
    ON identity.customer_profile TO zk_registration_owner;
GRANT REFERENCES (ledger_id,journal_id) ON finance.opening_grant TO zk_registration_owner;

GRANT zk_credential_writer, zk_opening_writer TO zk_registration_writer;
GRANT SELECT (id) ON finance.ledger TO zk_registration_writer;
GRANT INSERT (ledger_id,id,customer_id) ON finance.wallet_owner TO zk_registration_writer;
GRANT INSERT (ledger_id,id,owner_id) ON finance.account TO zk_registration_writer;
GRANT INSERT (ledger_id,owner_id,account_id) ON finance.wallet TO zk_registration_writer;
COMMIT;
