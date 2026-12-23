-- Separate Flyway history in staff. No role or enrollment is inferred from a customer.
CREATE TABLE staff.principal (
    id uuid PRIMARY KEY,
    status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'REVOKED')),
    created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

-- First supported event is a denied overview read. Extend the vocabulary by migration.
CREATE TABLE staff.access_audit (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id uuid NOT NULL REFERENCES staff.principal(id) ON DELETE RESTRICT,
    trace_id uuid NOT NULL,
    occurred_at timestamptz NOT NULL DEFAULT statement_timestamp(),
    operation text NOT NULL CHECK (operation = 'READ'),
    permission text NOT NULL CHECK (permission = 'OVERVIEW_READ'),
    target text NOT NULL CHECK (target = 'COMMAND_OVERVIEW'),
    outcome text NOT NULL CHECK (outcome = 'DENIED'),
    reason text NOT NULL CHECK (reason = 'MFA_REQUIRED')
);
CREATE INDEX staff_audit_actor_time ON staff.access_audit(actor_id, occurred_at);

-- Caller supplies only server-resolved IDs. No unstructured event content or caller timestamp.
CREATE FUNCTION staff.record_mfa_denial(actor uuid, trace uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
    INSERT INTO staff.access_audit(actor_id, trace_id, operation, permission, target, outcome, reason)
    VALUES (actor, trace, 'READ', 'OVERVIEW_READ', 'COMMAND_OVERVIEW', 'DENIED', 'MFA_REQUIRED');
$$;
REVOKE ALL ON FUNCTION staff.record_mfa_denial(uuid, uuid) FROM PUBLIC;
GRANT USAGE ON SCHEMA staff TO zk_staff_audit_writer;
GRANT EXECUTE ON FUNCTION staff.record_mfa_denial(uuid, uuid) TO zk_staff_audit_writer;
