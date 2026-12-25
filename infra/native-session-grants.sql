-- M8.3 phone sessions, after identity V7 and session-issuer-role.sql. Grant-only and repeatable.
GRANT EXECUTE ON FUNCTION identity.issue_device(uuid,uuid,text,bytea,bytea), identity.refresh_device(bytea,bytea,bytea),
    identity.end_device_session(bytea), identity.devices(bytea), identity.revoke_device(bytea,uuid)
    TO zk_session_issuer;
