-- Grant-only, repeatable. Phase H: the payments owner reads account numbers to resolve a recipient,
-- show the caller's own number and mask counterpart numbers. Column grants only, read-only. Skipped
-- while finance V5 is not applied yet (upgrade fixtures provision the previous version first).
DO $$
BEGIN
    IF to_regclass('finance.account_number') IS NOT NULL THEN
        GRANT SELECT (ledger_id, account_id, number) ON finance.account_number TO zk_payments_owner;
    END IF;
END;
$$;
