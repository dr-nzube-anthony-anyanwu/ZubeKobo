-- Opt-in after registration roles and throttle V2. No direct access to attempt data.
BEGIN;
GRANT USAGE ON SCHEMA throttle TO zk_registration_writer;
GRANT EXECUTE ON FUNCTION throttle.reserve_signup(bytea) TO zk_registration_writer;
COMMIT;
