-- Repeatable. Phase I: the customer role may call the security functions; the Command staff pool role
-- may call the review functions (each one checks SECURITY_REVIEW itself). The money functions move from
-- zk_customer_app (used by builds that never check approval) to zk_customer_approved (this build).
BEGIN;
GRANT zk_security_app TO zk_customer_app;
GRANT zk_payments_writer TO zk_customer_approved;
REVOKE zk_payments_writer FROM zk_customer_app;
-- M4: the security functions read earlier payments and holds to compute risk facts, and the review and
-- cancellation functions decide a held transfer through payments.settle_hold. Skipped until payments V6
-- exists, so provisioning that stops payments at an earlier version (upgrade fixtures) still works.
DO $$
BEGIN
    IF to_regclass('payments.transfer_hold') IS NOT NULL THEN
        GRANT USAGE ON SCHEMA payments TO zk_security_owner;
        GRANT SELECT (id, customer_id, source_account, target_account, amount_kobo) ON payments.intent TO zk_security_owner;
        GRANT SELECT (source_account, target_account, amount_kobo, state, decided_at) ON payments.payment TO zk_security_owner;
        GRANT SELECT (source_account, target_account, amount_kobo, state, held_at) ON payments.transfer_hold TO zk_security_owner;
        GRANT EXECUTE ON FUNCTION payments.settle_hold(uuid, boolean, text, uuid) TO zk_security_owner;
        GRANT SELECT (created_at) ON identity.customer TO zk_security_owner;
    END IF;
END
$$;
GRANT zk_security_staff TO zk_command_staff;
COMMIT;
