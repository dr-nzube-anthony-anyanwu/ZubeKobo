-- Separate, opt-in finance history. No customer seeds, opening credit or money writes.
CREATE TABLE finance.ledger (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind text NOT NULL UNIQUE CHECK (kind = 'REGISTERED')
);
INSERT INTO finance.ledger(kind) VALUES ('REGISTERED');

CREATE TABLE finance.wallet_owner (
    ledger_id uuid NOT NULL REFERENCES finance.ledger(id) ON DELETE RESTRICT,
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES identity.customer_profile(customer_id) ON DELETE RESTRICT,
    PRIMARY KEY (ledger_id, id),
    UNIQUE (ledger_id, customer_id)
);

CREATE TABLE finance.account (
    ledger_id uuid NOT NULL,
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL,
    PRIMARY KEY (ledger_id, id),
    FOREIGN KEY (ledger_id, owner_id) REFERENCES finance.wallet_owner(ledger_id, id) ON DELETE RESTRICT,
    UNIQUE (ledger_id, owner_id, id)
);

-- Only primary NGN wallets in this slice. Public references are independent of internal IDs.
CREATE TABLE finance.wallet (
    ledger_id uuid NOT NULL,
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL,
    account_id uuid NOT NULL,
    currency text NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
    reference text COLLATE "C" NOT NULL UNIQUE
        DEFAULT ('ZK-' || upper(replace(gen_random_uuid()::text, '-', '')))
        CHECK (reference ~ '^ZK-[0-9A-F]{32}$'),
    PRIMARY KEY (ledger_id, id),
    UNIQUE (ledger_id, owner_id, currency),
    UNIQUE (ledger_id, account_id),
    FOREIGN KEY (ledger_id, owner_id, account_id)
        REFERENCES finance.account(ledger_id, owner_id, id) ON DELETE RESTRICT
);
