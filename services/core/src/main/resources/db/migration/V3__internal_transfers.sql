-- The second beneficiary is used only by the isolated two-destination race fixture.
ALTER TABLE account DROP CONSTRAINT account_check,
    ADD CONSTRAINT account_owner_kind CHECK (
        (kind = 'CUSTOMER' AND owner_ref IN ('Ada','Emeka','Ife'))
        OR (kind = 'OPENING' AND owner_ref = 'Opening'));

-- Claim the key before taking account locks. Neither a claim without a result
-- nor a payment without its claim may commit.
CREATE TABLE transfer_claim (
    session_id uuid NOT NULL REFERENCES demo_session(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind = 'INTERNAL'),
    idempotency_key uuid NOT NULL,
    request_hash bytea NOT NULL CHECK (octet_length(request_hash) = 32),
    payment_id uuid NOT NULL,
    PRIMARY KEY (session_id,kind,idempotency_key),
    UNIQUE (session_id,payment_id)
);

CREATE TABLE payment (
    session_id uuid NOT NULL,
    id uuid NOT NULL,
    source_id uuid NOT NULL,
    target_id uuid NOT NULL,
    amount_kobo bigint NOT NULL CHECK (amount_kobo BETWEEN 1 AND 100000000),
    currency text NOT NULL CHECK (currency='NGN'),
    state text NOT NULL CHECK (state IN ('POSTED','DECLINED')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (session_id,id),
    CHECK (source_id <> target_id),
    FOREIGN KEY (session_id,id) REFERENCES transfer_claim(session_id,payment_id) ON DELETE CASCADE,
    FOREIGN KEY (session_id,source_id) REFERENCES account(session_id,id) DEFERRABLE INITIALLY DEFERRED,
    FOREIGN KEY (session_id,target_id) REFERENCES account(session_id,id) DEFERRABLE INITIALLY DEFERRED
);
ALTER TABLE transfer_claim ADD FOREIGN KEY (session_id,payment_id)
    REFERENCES payment(session_id,id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX payment_source ON payment(session_id,source_id,created_at,id);
CREATE INDEX payment_target ON payment(session_id,target_id,created_at,id);

ALTER TABLE journal ALTER COLUMN seed_ref DROP NOT NULL,
    ADD COLUMN payment_id uuid,
    ADD UNIQUE (session_id,payment_id),
    ADD CHECK ((seed_ref IS NULL) <> (payment_id IS NULL)),
    ADD FOREIGN KEY (session_id,payment_id) REFERENCES payment(session_id,id) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE payment_audit (
    session_id uuid NOT NULL,
    payment_id uuid NOT NULL,
    trace_id uuid NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (session_id,payment_id),
    FOREIGN KEY (session_id,payment_id) REFERENCES payment(session_id,id) ON DELETE CASCADE
);
CREATE TABLE outbox (
    session_id uuid NOT NULL,
    payment_id uuid NOT NULL,
    event_id uuid PRIMARY KEY,
    event_type text NOT NULL CHECK (event_type IN ('payment.posted','payment.declined')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (session_id,payment_id),
    FOREIGN KEY (session_id,payment_id) REFERENCES payment(session_id,id) ON DELETE CASCADE
);

-- Lock without granting the application UPDATE on account rows.
CREATE FUNCTION lock_transfer_accounts(s uuid, src uuid, dst uuid)
RETURNS TABLE(id uuid, owner_ref text) LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
    SELECT a.id,a.owner_ref FROM public.account a
    WHERE a.session_id=s AND a.id IN (src,dst) AND a.kind='CUSTOMER'
      AND a.currency='NGN' AND a.status='ACTIVE'
    ORDER BY a.id FOR UPDATE;
$$;
REVOKE ALL ON FUNCTION lock_transfer_accounts(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lock_transfer_accounts(uuid,uuid,uuid) TO zk_runtime;

-- V2 already requires a balanced pair. Also tie the exact pair to the payment.
CREATE VIEW inconsistent_payment AS
SELECT p.session_id,p.id FROM payment p
LEFT JOIN journal j ON (j.session_id,j.payment_id)=(p.session_id,p.id)
LEFT JOIN entry d ON (d.session_id,d.journal_id,d.line_no)=(j.session_id,j.id,1)
LEFT JOIN entry c ON (c.session_id,c.journal_id,c.line_no)=(j.session_id,j.id,2)
LEFT JOIN payment_audit a ON (a.session_id,a.payment_id)=(p.session_id,p.id)
LEFT JOIN outbox o ON (o.session_id,o.payment_id)=(p.session_id,p.id)
WHERE a.payment_id IS NULL OR o.event_type IS DISTINCT FROM ('payment.' || lower(p.state))
    OR (p.state='DECLINED' AND j.id IS NOT NULL)
    OR (p.state='POSTED' AND
        (d.account_id,d.delta_kobo,c.account_id,c.delta_kobo)
        IS DISTINCT FROM (p.source_id,-p.amount_kobo,p.target_id,p.amount_kobo));

CREATE FUNCTION check_payment_evidence() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public AS $$
BEGIN
    IF EXISTS (SELECT FROM inconsistent_payment WHERE session_id=NEW.session_id AND id=NEW.id) THEN
        RAISE EXCEPTION 'Inconsistent payment evidence' USING ERRCODE='23514';
    END IF;
    RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER payment_evidence AFTER INSERT ON payment
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_payment_evidence();

CREATE FUNCTION check_payment_journal() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public AS $$
BEGIN
    IF NEW.payment_id IS NOT NULL AND NOT EXISTS (
        SELECT FROM payment WHERE session_id=NEW.session_id AND id=NEW.payment_id AND state='POSTED'
    ) THEN
        RAISE EXCEPTION 'Payment not posted' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER posted_only BEFORE INSERT ON journal FOR EACH ROW EXECUTE FUNCTION check_payment_journal();

CREATE VIEW ledger_issue AS
SELECT session_id,id,'PAYMENT' AS issue FROM inconsistent_payment
UNION ALL
SELECT j.session_id,j.id,'JOURNAL' FROM journal j
LEFT JOIN entry e ON (e.session_id,e.journal_id)=(j.session_id,j.id)
GROUP BY j.session_id,j.id HAVING count(e.line_no)<>2 OR sum(e.delta_kobo)<>0
UNION ALL
SELECT a.session_id,a.id,'NEGATIVE' FROM account a
JOIN entry e ON (e.session_id,e.account_id)=(a.session_id,a.id)
WHERE a.kind='CUSTOMER' GROUP BY a.session_id,a.id HAVING sum(e.delta_kobo)<0;

GRANT SELECT, INSERT ON transfer_claim,payment,payment_audit,outbox TO zk_runtime;
GRANT SELECT ON inconsistent_payment,ledger_issue TO zk_runtime;
