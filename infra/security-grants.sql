-- Repeatable. Phase I: the customer role may call the security functions; the Command staff pool role
-- may call the review functions (each one checks SECURITY_REVIEW itself). The money functions move from
-- zk_customer_app (used by builds that never check approval) to zk_customer_approved (this build).
BEGIN;
GRANT zk_security_app TO zk_customer_app;
GRANT zk_payments_writer TO zk_customer_approved;
REVOKE zk_payments_writer FROM zk_customer_app;
GRANT zk_security_staff TO zk_command_staff;
COMMIT;
