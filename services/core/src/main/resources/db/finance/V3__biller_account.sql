-- Phase D. One system account per registered ledger receives simulated bill settlements.
-- No customer can own or sign in to it. Existing accounts are unchanged.
ALTER TABLE finance.account DROP CONSTRAINT account_scope;
ALTER TABLE finance.account ADD CONSTRAINT account_scope CHECK (
    (kind = 'CUSTOMER' AND owner_id IS NOT NULL) OR
    (kind IN ('OPENING', 'BILLER') AND owner_id IS NULL)
);
CREATE UNIQUE INDEX one_biller_account ON finance.account(ledger_id) WHERE kind = 'BILLER';
INSERT INTO finance.account(ledger_id, kind) SELECT id, 'BILLER' FROM finance.ledger;
