-- Grant-only, repeatable. Phase B capabilities for the customer role, plus a separate decider role
-- that the runtime login may switch into for simulated verification decisions. Neither is inherited.
BEGIN;
GRANT zk_verify_customer, zk_payments_writer TO zk_customer_app;
GRANT zk_verify_decider TO zk_runtime WITH INHERIT FALSE, SET TRUE;
-- Phase D: the bill worker pool switches into this role. Never inherited by demo or customer queries.
GRANT zk_bills_worker TO zk_runtime WITH INHERIT FALSE, SET TRUE;
COMMIT;
