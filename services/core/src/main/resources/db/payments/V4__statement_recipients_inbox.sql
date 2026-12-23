-- Phase G. Unified statement, saved recipients and a notifications inbox. V1–V3 stay as applied.
-- Statement amounts come from the wallet's own ledger lines, so the statement always agrees with the
-- balance. Pending, failed and declined items are listed with their status and move no money.

-- ---- statement ---------------------------------------------------------------------------------------

-- Every item that touches the customer's wallet. r_delta is the posted change to the wallet (zero when
-- nothing moved). r_amount is the item amount shown to the customer, always positive.
CREATE FUNCTION payments.statement_lines(v_actor uuid)
RETURNS TABLE(r_id uuid, r_kind text, r_status text, r_amount bigint, r_delta bigint, r_title text,
              r_detail text, r_reference text, r_at timestamptz)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
    WITH me AS MATERIALIZED (SELECT w_ledger, w_account FROM payments.wallet_of(v_actor))
    -- Opening credit
    SELECT g.journal_id, 'OPENING', 'POSTED', e.delta_kobo, e.delta_kobo, 'Welcome credit',
           'Simulated opening balance', NULL::text, g.posted_at
    FROM me JOIN finance.opening_entry e ON e.ledger_id = me.w_ledger AND e.account_id = me.w_account
    JOIN finance.opening_grant g ON (g.ledger_id, g.journal_id) = (e.ledger_id, e.journal_id)
    UNION ALL
    -- Transfers: one row per payment, declines for the sender only
    SELECT l.r_id, CASE WHEN l.r_direction = 'OUT' THEN 'TRANSFER_OUT' ELSE 'TRANSFER_IN' END, l.r_state,
           l.r_amount,
           CASE WHEN l.r_state <> 'POSTED' THEN 0 WHEN l.r_direction = 'OUT' THEN -l.r_amount ELSE l.r_amount END,
           CASE WHEN l.r_direction = 'OUT' THEN 'To ' ELSE 'From ' END || l.r_counterparty,
           l.r_counterparty_ref || coalesce(' · ' || l.r_reason, ''), l.r_reference, l.r_at
    FROM payments.lines(v_actor) l
    UNION ALL
    -- Bills: pending holds and failures move nothing
    SELECT b.id, 'BILL',
           CASE b.state WHEN 'POSTED' THEN 'POSTED' WHEN 'RESERVED' THEN 'PENDING' ELSE 'FAILED' END,
           b.amount_kobo,
           coalesce((SELECT sum(x.delta_kobo) FROM payments.bill_entry x
                     WHERE x.bill_id = b.id AND x.account_id = me.w_account), 0),
           bl.name, 'Meter ' || b.meter, b.provider_ref, coalesce(b.settled_at, b.created_at)
    FROM me JOIN payments.bill b ON b.customer_id = v_actor
    JOIN payments.meter m ON m.number = b.meter JOIN payments.biller bl ON bl.code = m.biller
    UNION ALL
    -- Savings and loan movements
    SELECT m.id, m.kind, 'POSTED', m.amount_kobo,
           coalesce((SELECT sum(x.delta_kobo) FROM payments.movement_entry x
                     WHERE x.movement_id = m.id AND x.account_id = me.w_account), 0),
           CASE m.kind WHEN 'SAVINGS_DEPOSIT' THEN 'Saved to ' || g.name
                       WHEN 'SAVINGS_WITHDRAWAL' THEN 'Withdrawn from ' || g.name
                       WHEN 'LOAN_DISBURSEMENT' THEN 'Loan paid out'
                       ELSE 'Loan repayment' END,
           CASE WHEN m.kind LIKE 'LOAN%' THEN 'Simulated loan' ELSE 'Savings goal' END,
           NULL::text, m.created_at
    FROM me JOIN payments.movement m ON m.customer_id = v_actor
    LEFT JOIN payments.savings_goal g ON g.id = m.goal_id;
$$;

-- Newest first, keyset cursor on (time, id). Filters: kind group, Lagos date range, text, exact amount.
CREATE FUNCTION payments.statement(digest bytea, p_before_at timestamptz, p_before_id uuid, p_group text,
                                   p_from timestamptz, p_to timestamptz, p_text text, p_amount bigint,
                                   p_limit integer)
RETURNS TABLE(r_id uuid, r_kind text, r_status text, r_amount bigint, r_delta bigint, r_title text,
              r_detail text, r_reference text, r_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    pattern text;
BEGIN
    IF p_group IS NOT NULL AND p_group NOT IN ('TRANSFERS','BILLS','SAVINGS','LOANS') THEN
        RAISE EXCEPTION 'Unknown group' USING ERRCODE = 'ZKINV';
    END IF;
    IF p_text IS NOT NULL THEN
        IF char_length(p_text) > 40 THEN RAISE EXCEPTION 'Search too long' USING ERRCODE = 'ZKINV'; END IF;
        pattern := '%' || replace(replace(replace(p_text, '\', '\\'), '%', '\%'), '_', '\_') || '%';
    END IF;
    RETURN QUERY
    SELECT s.* FROM payments.statement_lines(v_actor) s
    WHERE (p_before_at IS NULL OR (s.r_at, s.r_id) < (p_before_at, p_before_id))
      AND (p_group IS NULL
           OR (p_group = 'TRANSFERS' AND s.r_kind IN ('TRANSFER_OUT','TRANSFER_IN'))
           OR (p_group = 'BILLS' AND s.r_kind = 'BILL')
           OR (p_group = 'SAVINGS' AND s.r_kind LIKE 'SAVINGS%')
           OR (p_group = 'LOANS' AND s.r_kind LIKE 'LOAN%'))
      AND (p_from IS NULL OR s.r_at >= p_from)
      AND (p_to IS NULL OR s.r_at < p_to)
      AND (pattern IS NULL OR s.r_title ILIKE pattern OR s.r_detail ILIKE pattern
           OR coalesce(s.r_reference, '') ILIKE pattern)
      AND (p_amount IS NULL OR s.r_amount = p_amount)
    ORDER BY s.r_at DESC, s.r_id DESC
    -- 51: the caller asks for one more than a full page to know whether another page exists.
    LIMIT least(greatest(coalesce(p_limit, 20), 1), 51);
END;
$$;

-- A period statement, oldest first, with balances from posted lines only. At most 1,000 lines.
CREATE FUNCTION payments.statement_period(digest bytea, p_from timestamptz, p_to timestamptz)
RETURNS TABLE(r_opening bigint, r_closing bigint, r_truncated boolean, r_lines jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
BEGIN
    IF p_from IS NULL OR p_to IS NULL OR p_from >= p_to OR p_to - p_from > interval '367 days' THEN
        RAISE EXCEPTION 'Period not valid' USING ERRCODE = 'ZKINV';
    END IF;
    RETURN QUERY
    WITH all_lines AS MATERIALIZED (SELECT * FROM payments.statement_lines(v_actor)),
         period AS (SELECT * FROM all_lines WHERE r_at >= p_from AND r_at < p_to
                    ORDER BY r_at, r_id LIMIT 1001)
    SELECT (SELECT coalesce(sum(r_delta), 0) FROM all_lines WHERE r_at < p_from)::bigint,
           (SELECT coalesce(sum(r_delta), 0) FROM all_lines WHERE r_at < p_to)::bigint,
           (SELECT count(*) > 1000 FROM period),
           coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.r_id, 'kind', p.r_kind, 'status', p.r_status,
                         'amountKobo', p.r_amount, 'deltaKobo', p.r_delta, 'title', p.r_title,
                         'detail', p.r_detail, 'reference', p.r_reference, 'at', p.r_at) ORDER BY p.r_at, p.r_id)
                     FROM (SELECT * FROM period ORDER BY r_at, r_id LIMIT 1000) p), '[]'::jsonb);
END;
$$;

-- ---- saved recipients --------------------------------------------------------------------------------

CREATE TABLE payments.beneficiary (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES identity.customer_profile(customer_id) ON DELETE RESTRICT,
    request_key uuid NOT NULL,
    ledger_id uuid NOT NULL,
    target_account uuid NOT NULL,
    nickname text NOT NULL CHECK (char_length(nickname) BETWEEN 1 AND 30 AND nickname = btrim(nickname)
                                  AND nickname !~ '[[:cntrl:]]'),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    removed_at timestamptz CHECK (removed_at IS NULL OR removed_at >= created_at),
    UNIQUE (customer_id, request_key),
    FOREIGN KEY (ledger_id, target_account) REFERENCES finance.account(ledger_id, id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX one_active_beneficiary ON payments.beneficiary(customer_id, target_account)
    WHERE removed_at IS NULL;

-- Save a recipient by full wallet reference. Same key and details replay; a reused key with other
-- details is a conflict. Saving a recipient that is already saved returns the existing entry.
CREATE FUNCTION payments.add_beneficiary(digest bytea, p_key uuid, p_reference text, p_nickname text)
RETURNS TABLE(r_id uuid, r_replay boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    src record;
    v_target uuid;
    prior record;
BEGIN
    SELECT w_ledger, w_account INTO STRICT src FROM payments.wallet_of(v_actor);
    SELECT w.account_id INTO v_target FROM finance.wallet w
        WHERE w.ledger_id = src.w_ledger AND w.reference = upper(btrim(p_reference)) AND w.currency = 'NGN';
    IF v_target IS NULL THEN RAISE EXCEPTION 'No such wallet' USING ERRCODE = 'ZKNFD'; END IF;
    IF v_target = src.w_account THEN RAISE EXCEPTION 'Cannot save yourself' USING ERRCODE = 'ZKSLF'; END IF;
    PERFORM pg_advisory_xact_lock(7404, hashtext(v_actor::text));
    SELECT b.id, b.target_account, b.nickname INTO prior FROM payments.beneficiary b
        WHERE b.customer_id = v_actor AND b.request_key = p_key;
    IF FOUND THEN
        IF prior.target_account <> v_target OR prior.nickname <> btrim(p_nickname) THEN
            RAISE EXCEPTION 'Request key reused with different details' USING ERRCODE = 'ZKCON';
        END IF;
        RETURN QUERY SELECT prior.id, true;
        RETURN;
    END IF;
    SELECT b.id INTO prior FROM payments.beneficiary b
        WHERE b.customer_id = v_actor AND b.target_account = v_target AND b.removed_at IS NULL;
    IF FOUND THEN RETURN QUERY SELECT prior.id, true; RETURN; END IF;
    IF (SELECT count(*) FROM payments.beneficiary b WHERE b.customer_id = v_actor AND b.removed_at IS NULL) >= 50 THEN
        RAISE EXCEPTION 'Too many saved recipients' USING ERRCODE = 'ZKLIM';
    END IF;
    RETURN QUERY
        INSERT INTO payments.beneficiary(customer_id, request_key, ledger_id, target_account, nickname)
        VALUES (v_actor, p_key, src.w_ledger, v_target, btrim(p_nickname)) RETURNING id, false;
END;
$$;

-- The caller's own saved recipients with the current name. The full reference is the one they typed.
CREATE FUNCTION payments.beneficiaries(digest bytea)
RETURNS TABLE(r_id uuid, r_nickname text, r_name text, r_reference text, r_created timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    SELECT b.id, b.nickname, p.display_name, w.reference, b.created_at
    FROM payments.beneficiary b
    JOIN finance.wallet w ON w.ledger_id = b.ledger_id AND w.account_id = b.target_account
    JOIN finance.wallet_owner o ON (o.ledger_id, o.id) = (w.ledger_id, w.owner_id)
    JOIN identity.customer_profile p ON p.customer_id = o.customer_id
    WHERE b.customer_id = payments.signed_in(digest) AND b.removed_at IS NULL
    ORDER BY lower(b.nickname), b.id;
$$;

-- Removal keeps the row. False for anyone else's or an already removed entry.
CREATE FUNCTION payments.remove_beneficiary(digest bytea, p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
    UPDATE payments.beneficiary SET removed_at = clock_timestamp()
        WHERE id = p_id AND customer_id = payments.signed_in(digest) AND removed_at IS NULL;
    RETURN FOUND;
END;
$$;

-- ---- notifications -----------------------------------------------------------------------------------

-- Written by triggers as events commit. Nothing in a notification moves money.
CREATE TABLE payments.notification (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id uuid NOT NULL REFERENCES identity.customer_profile(customer_id) ON DELETE RESTRICT,
    kind text NOT NULL CHECK (kind IN ('TRANSFER_RECEIVED','BILL_PAID','BILL_FAILED')),
    subject uuid NOT NULL,
    amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
    detail text NOT NULL CHECK (char_length(detail) BETWEEN 1 AND 120),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    read_at timestamptz,
    UNIQUE (customer_id, kind, subject)
);
CREATE INDEX unread_notification ON payments.notification(customer_id, created_at) WHERE read_at IS NULL;

CREATE FUNCTION payments.notify_received() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_recipient uuid;
    v_sender text;
BEGIN
    SELECT o.customer_id INTO v_recipient FROM finance.wallet w
        JOIN finance.wallet_owner o ON (o.ledger_id, o.id) = (w.ledger_id, w.owner_id)
        WHERE w.ledger_id = NEW.ledger_id AND w.account_id = NEW.target_account;
    SELECT p.display_name INTO v_sender FROM identity.customer_profile p WHERE p.customer_id = NEW.customer_id;
    IF v_recipient IS NOT NULL THEN
        INSERT INTO payments.notification(customer_id, kind, subject, amount_kobo, detail)
        VALUES (v_recipient, 'TRANSFER_RECEIVED', NEW.id, NEW.amount_kobo, 'From ' || left(coalesce(v_sender, 'a customer'), 60))
        ON CONFLICT DO NOTHING;
    END IF;
    RETURN NULL;
END;
$$;
CREATE TRIGGER payment_received AFTER INSERT ON payments.payment
    FOR EACH ROW WHEN (NEW.state = 'POSTED') EXECUTE FUNCTION payments.notify_received();

CREATE FUNCTION payments.notify_bill() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_name text;
BEGIN
    IF TG_OP = 'UPDATE' AND OLD.state = NEW.state THEN RETURN NULL; END IF;
    IF NEW.state NOT IN ('POSTED','RELEASED','DECLINED') THEN RETURN NULL; END IF;
    SELECT bl.name INTO v_name FROM payments.meter m JOIN payments.biller bl ON bl.code = m.biller
        WHERE m.number = NEW.meter;
    INSERT INTO payments.notification(customer_id, kind, subject, amount_kobo, detail)
    VALUES (NEW.customer_id, CASE WHEN NEW.state = 'POSTED' THEN 'BILL_PAID' ELSE 'BILL_FAILED' END, NEW.id,
            NEW.amount_kobo, left(coalesce(v_name, 'Bill') || ' · meter ' || NEW.meter, 120))
    ON CONFLICT DO NOTHING;
    RETURN NULL;
END;
$$;
CREATE TRIGGER bill_outcome AFTER INSERT OR UPDATE OF state ON payments.bill
    FOR EACH ROW EXECUTE FUNCTION payments.notify_bill();

-- The caller's notifications (newest 50) plus a reminder for each unpaid installment due within
-- seven Lagos days or overdue. Reminders have no id and disappear once paid.
CREATE FUNCTION payments.inbox(digest bytea)
RETURNS TABLE(r_id uuid, r_kind text, r_amount bigint, r_detail text, r_at timestamptz, r_read boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    WITH me AS MATERIALIZED (SELECT payments.signed_in(digest) AS id)
    (SELECT n.id, n.kind, n.amount_kobo, n.detail, n.created_at, n.read_at IS NOT NULL
     FROM me JOIN payments.notification n ON n.customer_id = me.id
     ORDER BY n.created_at DESC, n.id DESC LIMIT 50)
    UNION ALL
    SELECT NULL::uuid, CASE WHEN i.due_date < (clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date
                            THEN 'LOAN_OVERDUE' ELSE 'LOAN_DUE' END,
           i.amount_kobo - i.paid_kobo, 'Installment ' || i.number || ' due ' || to_char(i.due_date, 'DD Mon YYYY'),
           (i.due_date::timestamp AT TIME ZONE 'Africa/Lagos'), false
    FROM me JOIN payments.loan l ON l.customer_id = me.id AND l.status = 'ACTIVE'
    JOIN payments.loan_installment i ON i.loan_id = l.id AND i.paid_kobo < i.amount_kobo
    WHERE i.due_date <= (clock_timestamp() AT TIME ZONE 'Africa/Lagos')::date + 7;
$$;

-- Mark one or all of the caller's notifications read. Returns how many changed.
CREATE FUNCTION payments.read_notifications(digest bytea, p_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
    v_actor uuid := payments.signed_in(digest);
    changed integer;
BEGIN
    UPDATE payments.notification SET read_at = clock_timestamp()
        WHERE customer_id = v_actor AND read_at IS NULL AND (p_id IS NULL OR id = p_id);
    GET DIAGNOSTICS changed = ROW_COUNT;
    RETURN changed;
END;
$$;

REVOKE ALL ON FUNCTION payments.statement_lines(uuid),
    payments.statement(bytea, timestamptz, uuid, text, timestamptz, timestamptz, text, bigint, integer),
    payments.statement_period(bytea, timestamptz, timestamptz), payments.add_beneficiary(bytea, uuid, text, text),
    payments.beneficiaries(bytea), payments.remove_beneficiary(bytea, uuid), payments.notify_received(),
    payments.notify_bill(), payments.inbox(bytea), payments.read_notifications(bytea, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
    payments.statement(bytea, timestamptz, uuid, text, timestamptz, timestamptz, text, bigint, integer),
    payments.statement_period(bytea, timestamptz, timestamptz), payments.add_beneficiary(bytea, uuid, text, text),
    payments.beneficiaries(bytea), payments.remove_beneficiary(bytea, uuid), payments.inbox(bytea),
    payments.read_notifications(bytea, uuid) TO zk_payments_writer;
