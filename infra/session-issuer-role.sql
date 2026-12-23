-- Optional after identity V5, throttle V1 and verifier grants. No login or runtime membership.
BEGIN;
GRANT EXECUTE ON FUNCTION identity.login_candidate(text) TO zk_customer_verifier;
CREATE ROLE zk_session_issuer NOLOGIN;
GRANT zk_customer_verifier TO zk_session_issuer;
GRANT EXECUTE ON FUNCTION identity.issue_session(uuid,uuid,bytea), identity.session_actor(bytea)
    TO zk_session_issuer;
COMMIT;
