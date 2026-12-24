-- Privileged prerequisite for Phase I (transaction approval), after identity, staff and command.
-- The owner reads only the identity columns sessions and recovery need and may end a customer's sessions.
-- zk_security_app carries the customer functions, zk_security_staff the Command review functions.
-- zk_customer_approved is the customer pool role of builds that check transaction approval: it has
-- everything zk_customer_app has plus the money functions (security-grants.sql moves them there), so
-- an older build, which switches into zk_customer_app, cannot move money on an upgraded database.
BEGIN;
CREATE ROLE zk_customer_approved NOLOGIN;
GRANT zk_customer_app TO zk_customer_approved;
GRANT zk_customer_approved TO zk_runtime WITH INHERIT FALSE, SET TRUE;
CREATE ROLE zk_security_owner NOLOGIN;
CREATE ROLE zk_security_app NOLOGIN;
CREATE ROLE zk_security_staff NOLOGIN;
CREATE SCHEMA security AUTHORIZATION zk_security_owner;
REVOKE ALL ON SCHEMA security FROM PUBLIC;
GRANT USAGE ON SCHEMA identity, staff TO zk_security_owner;
GRANT EXECUTE ON FUNCTION identity.session_actor(bytea) TO zk_security_owner;
GRANT SELECT (id, auth_version), UPDATE (auth_version), REFERENCES (id) ON identity.customer TO zk_security_owner;
GRANT SELECT (id, customer_id, token_hash, issued_at, idle_until, absolute_until, revoked_at, auth_version),
    UPDATE (revoked_at) ON identity.login_session TO zk_security_owner;
GRANT SELECT (customer_id, username, display_name) ON identity.customer_profile TO zk_security_owner;
GRANT EXECUTE ON FUNCTION staff.actor_with(bytea, text, boolean),
    staff.append_audit(uuid, uuid, text, text, text, text, text, text) TO zk_security_owner;
GRANT USAGE ON SCHEMA security TO zk_security_app, zk_security_staff;
COMMIT;
