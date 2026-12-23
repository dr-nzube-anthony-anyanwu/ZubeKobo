-- Optional after identity V6 and session-issuer-role.sql.
GRANT EXECUTE ON FUNCTION identity.revoke_session(bytea), identity.renew_session(bytea)
    TO zk_session_issuer;
