-- Grant-only, repeatable. After finance V4, before payments V3: savings goals create their own
-- SAVINGS account. The payments owner may insert only these columns, through its own functions.
GRANT INSERT (ledger_id, owner_id, kind) ON finance.account TO zk_payments_owner;
