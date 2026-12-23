-- Grant-only, repeatable. Phase G: the payments owner reads when each opening credit was posted, so
-- the customer's statement can start with it. Column grants only.
BEGIN;
GRANT SELECT (ledger_id, journal_id, account_id, delta_kobo) ON finance.opening_entry TO zk_payments_owner;
GRANT SELECT (ledger_id, journal_id, posted_at) ON finance.opening_grant TO zk_payments_owner;
COMMIT;
