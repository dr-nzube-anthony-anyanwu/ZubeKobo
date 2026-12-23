-- Opt-in disposable login limits. No application login or membership.
BEGIN;
CREATE ROLE zk_throttle_owner NOLOGIN;
CREATE ROLE zk_login_limiter NOLOGIN;
CREATE SCHEMA throttle AUTHORIZATION zk_throttle_owner;
REVOKE ALL ON SCHEMA throttle FROM PUBLIC;
COMMIT;
