CREATE TABLE account (
    session_id uuid NOT NULL REFERENCES demo_session(id) ON DELETE CASCADE,
    id uuid NOT NULL,
    owner_ref text NOT NULL,
    kind text NOT NULL,
    currency text NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
    status text NOT NULL DEFAULT 'ACTIVE' CHECK (status = 'ACTIVE'),
    PRIMARY KEY (session_id, id),
    UNIQUE (session_id, owner_ref),
    CHECK ((kind = 'CUSTOMER' AND owner_ref IN ('Ada', 'Emeka'))
        OR (kind = 'OPENING' AND owner_ref = 'Opening'))
);

CREATE TABLE journal (
    session_id uuid NOT NULL REFERENCES demo_session(id) ON DELETE CASCADE,
    id uuid NOT NULL,
    seed_ref text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (session_id, id),
    UNIQUE (session_id, seed_ref)
);

CREATE TABLE entry (
    session_id uuid NOT NULL,
    journal_id uuid NOT NULL,
    line_no smallint NOT NULL CHECK (line_no IN (1, 2)),
    account_id uuid NOT NULL,
    delta_kobo bigint NOT NULL CHECK (delta_kobo <> 0),
    PRIMARY KEY (session_id, journal_id, line_no),
    UNIQUE (session_id, journal_id, account_id),
    FOREIGN KEY (session_id, journal_id) REFERENCES journal(session_id, id) ON DELETE CASCADE,
    FOREIGN KEY (session_id, account_id) REFERENCES account(session_id, id) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX entry_account ON entry (session_id, account_id);

-- Runtime access is insert-only for journals and lines. Two slots prevent extra lines.
CREATE FUNCTION check_opening_pair() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, public AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM entry WHERE session_id = NEW.session_id AND journal_id = NEW.id
        HAVING count(*) = 2 AND sum(delta_kobo) = 0
    ) THEN
        RAISE EXCEPTION 'Unbalanced opening journal' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END
$$;
CREATE CONSTRAINT TRIGGER require_opening_pair AFTER INSERT ON journal
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_opening_pair();

-- The caller cannot pick a session or supply an artificial cutoff.
CREATE FUNCTION purge_expired_sessions() RETURNS bigint LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
    WITH removed AS (
        DELETE FROM public.demo_session WHERE expires_at <= CURRENT_TIMESTAMP RETURNING 1
    ) SELECT count(*) FROM removed;
$$;
REVOKE ALL ON FUNCTION purge_expired_sessions() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION purge_expired_sessions() TO zk_runtime;
GRANT SELECT, INSERT ON demo_session, account, journal, entry TO zk_runtime;
GRANT UPDATE (revoked_at) ON demo_session TO zk_runtime;
