-- A clearing destination is private to its session and never a customer account.
ALTER TABLE account DROP CONSTRAINT account_owner_kind,
    ADD CONSTRAINT account_owner_kind CHECK (
        (kind='CUSTOMER' AND owner_ref IN ('Ada','Emeka','Ife'))
        OR (kind='OPENING' AND owner_ref='Opening')
        OR (kind='CLEARING' AND owner_ref='Clearing'));
INSERT INTO account(session_id,id,owner_ref,kind)
SELECT id,gen_random_uuid(),'Clearing','CLEARING' FROM demo_session;

ALTER TABLE transfer_claim DROP CONSTRAINT transfer_claim_kind_check,
    ADD CHECK (kind IN ('INTERNAL','PROVIDER'));
ALTER TABLE payment DROP CONSTRAINT payment_state_check,
    ADD COLUMN provider_ref uuid UNIQUE,
    ADD CHECK (state IN ('RESERVED','POSTED','DECLINED')),
    ADD CHECK (provider_ref IS NULL OR provider_ref=id);
ALTER TABLE outbox DROP CONSTRAINT outbox_event_type_check,
    ADD CHECK (event_type IN ('payment.posted','payment.declined','payment.reserved'));

-- Source and kobo come from the immutable payment. Never copy the amount.
CREATE TABLE hold (
    session_id uuid NOT NULL,
    payment_id uuid NOT NULL,
    status text NOT NULL CHECK (status='ACTIVE'),
    PRIMARY KEY(session_id,payment_id),
    FOREIGN KEY(session_id,payment_id) REFERENCES payment(session_id,id) ON DELETE CASCADE
);
GRANT SELECT,INSERT ON hold TO zk_runtime;

CREATE FUNCTION check_active_hold() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public AS $$
BEGIN
    IF NOT EXISTS (SELECT FROM payment WHERE session_id=NEW.session_id
                   AND id=NEW.payment_id AND state='RESERVED') THEN
        RAISE EXCEPTION 'Hold requires a reservation' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END
$$;
CREATE TRIGGER reserved_only BEFORE INSERT ON hold FOR EACH ROW EXECUTE FUNCTION check_active_hold();

CREATE FUNCTION lock_reservation_accounts(s uuid, src uuid, dst uuid)
RETURNS TABLE(id uuid,owner_ref text) LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
    SELECT a.id,a.owner_ref FROM public.account a
    WHERE a.session_id=s AND a.currency='NGN' AND a.status='ACTIVE'
      AND ((a.id=src AND a.kind='CUSTOMER' AND a.owner_ref='Ada')
        OR (a.id=dst AND a.kind='CLEARING'))
    ORDER BY a.id FOR UPDATE;
$$;
REVOKE ALL ON FUNCTION lock_reservation_accounts(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lock_reservation_accounts(uuid,uuid,uuid) TO zk_runtime;

-- Aggregate separately so multiple holds never multiply journal lines.
CREATE VIEW customer_funds AS
SELECT a.session_id,a.id,a.owner_ref,a.currency,
    coalesce((SELECT sum(e.delta_kobo) FROM entry e
              WHERE (e.session_id,e.account_id)=(a.session_id,a.id)),0)::bigint AS posted,
    coalesce((SELECT sum(p.amount_kobo) FROM payment p
              JOIN hold h ON (h.session_id,h.payment_id)=(p.session_id,p.id)
              WHERE (p.session_id,p.source_id)=(a.session_id,a.id) AND h.status='ACTIVE'),0)::bigint AS held
FROM account a WHERE a.kind='CUSTOMER';
GRANT SELECT ON customer_funds TO zk_runtime;

-- Preserve V3 evidence rules and include reservations in its deferred check.
CREATE OR REPLACE VIEW inconsistent_payment AS
SELECT p.session_id,p.id FROM payment p
JOIN transfer_claim k ON (k.session_id,k.payment_id)=(p.session_id,p.id)
LEFT JOIN account s ON (s.session_id,s.id)=(p.session_id,p.source_id)
LEFT JOIN account t ON (t.session_id,t.id)=(p.session_id,p.target_id)
LEFT JOIN hold h ON (h.session_id,h.payment_id)=(p.session_id,p.id)
LEFT JOIN journal j ON (j.session_id,j.payment_id)=(p.session_id,p.id)
LEFT JOIN entry d ON (d.session_id,d.journal_id,d.line_no)=(j.session_id,j.id,1)
LEFT JOIN entry c ON (c.session_id,c.journal_id,c.line_no)=(j.session_id,j.id,2)
LEFT JOIN payment_audit a ON (a.session_id,a.payment_id)=(p.session_id,p.id)
LEFT JOIN outbox o ON (o.session_id,o.payment_id)=(p.session_id,p.id)
WHERE a.payment_id IS NULL OR o.event_type IS DISTINCT FROM ('payment.' || lower(p.state))
    OR s.owner_ref IS DISTINCT FROM 'Ada'
    OR (k.kind='INTERNAL' AND (p.provider_ref IS NOT NULL OR p.state='RESERVED' OR t.kind IS DISTINCT FROM 'CUSTOMER'))
    OR (k.kind='PROVIDER' AND (p.provider_ref IS NULL OR p.state='POSTED' OR t.kind IS DISTINCT FROM 'CLEARING'))
    OR (p.state='RESERVED') <> (h.payment_id IS NOT NULL)
    OR (p.state<>'POSTED' AND j.id IS NOT NULL)
    OR (p.state='POSTED' AND
        (d.account_id,d.delta_kobo,c.account_id,c.delta_kobo)
        IS DISTINCT FROM (p.source_id,-p.amount_kobo,p.target_id,p.amount_kobo));

CREATE OR REPLACE VIEW ledger_issue AS
SELECT session_id,id,'PAYMENT' AS issue FROM inconsistent_payment
UNION ALL
SELECT j.session_id,j.id,'JOURNAL' FROM journal j
LEFT JOIN entry e ON (e.session_id,e.journal_id)=(j.session_id,j.id)
GROUP BY j.session_id,j.id HAVING count(e.line_no)<>2 OR sum(e.delta_kobo)<>0
UNION ALL
SELECT session_id,id,'NEGATIVE' FROM customer_funds WHERE posted<held;
