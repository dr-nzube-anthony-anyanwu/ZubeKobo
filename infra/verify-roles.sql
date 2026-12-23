-- Privileged prerequisite for the verify history, after identity V6.
-- The owner may add one trigger to customer profiles so every new customer starts Unverified.
BEGIN;
CREATE ROLE zk_verify_owner NOLOGIN;
CREATE ROLE zk_verify_customer NOLOGIN;
CREATE ROLE zk_verify_decider NOLOGIN;
CREATE SCHEMA verify AUTHORIZATION zk_verify_owner;
REVOKE ALL ON SCHEMA verify FROM PUBLIC;
GRANT USAGE ON SCHEMA identity TO zk_verify_owner;
GRANT SELECT (customer_id), REFERENCES (customer_id) ON identity.customer_profile TO zk_verify_owner;
GRANT TRIGGER ON identity.customer_profile TO zk_verify_owner;
GRANT EXECUTE ON FUNCTION identity.session_actor(bytea) TO zk_verify_owner;
COMMIT;
