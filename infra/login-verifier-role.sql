-- Opt-in after identity V4 and throttle V1. No application login or session writes.
BEGIN;
CREATE ROLE zk_customer_verifier NOLOGIN;
GRANT zk_login_limiter TO zk_customer_verifier;
GRANT USAGE ON SCHEMA identity TO zk_customer_verifier;
GRANT EXECUTE ON FUNCTION identity.login_credential(text) TO zk_customer_verifier;
COMMIT;
