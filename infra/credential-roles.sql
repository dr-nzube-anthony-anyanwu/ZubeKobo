-- Opt-in after identity V3. No login or role membership is created.
BEGIN;
CREATE ROLE zk_credential_writer NOLOGIN;
CREATE ROLE zk_credential_reader NOLOGIN;
GRANT USAGE ON SCHEMA identity TO zk_credential_writer, zk_credential_reader;
GRANT INSERT (customer_id, password_hash) ON identity.customer_credential TO zk_credential_writer;
GRANT EXECUTE ON FUNCTION identity.credential_for(uuid) TO zk_credential_reader;
COMMIT;
