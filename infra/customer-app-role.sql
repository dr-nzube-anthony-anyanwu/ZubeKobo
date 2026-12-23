-- Final privileged step. One role carries the customer capabilities used by the Java service.
-- The runtime login may switch into it but does not inherit it, so demo queries never gain
-- customer privileges by accident. Requires PostgreSQL 16 or later.
BEGIN;
CREATE ROLE zk_customer_app NOLOGIN;
GRANT zk_registration_writer, zk_session_issuer, zk_portal_reader TO zk_customer_app;
GRANT zk_customer_app TO zk_runtime WITH INHERIT FALSE, SET TRUE;
COMMIT;
