-- One-time privileged prerequisite for the opt-in identity migration.
BEGIN;
CREATE ROLE zk_identity_owner NOLOGIN;
CREATE ROLE zk_login_cleanup NOLOGIN;
CREATE SCHEMA identity AUTHORIZATION zk_identity_owner;
REVOKE ALL ON SCHEMA identity FROM PUBLIC;
COMMIT;
