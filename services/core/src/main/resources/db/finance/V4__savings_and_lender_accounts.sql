-- Phase E. Savings goals get customer-owned SAVINGS accounts. One LENDER system account per ledger funds
-- simulated loans and receives repayments. Existing accounts are unchanged.
ALTER TABLE finance.account DROP CONSTRAINT account_scope;
ALTER TABLE finance.account ADD CONSTRAINT account_scope CHECK (
    (kind IN ('CUSTOMER', 'SAVINGS') AND owner_id IS NOT NULL) OR
    (kind IN ('OPENING', 'BILLER', 'LENDER') AND owner_id IS NULL)
);
CREATE UNIQUE INDEX one_lender_account ON finance.account(ledger_id) WHERE kind = 'LENDER';
INSERT INTO finance.account(ledger_id, kind) SELECT id, 'LENDER' FROM finance.ledger;
