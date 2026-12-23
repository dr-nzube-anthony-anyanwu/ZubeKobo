-- Privileged prerequisite for the command history, after staff V3, verify V3 and payments V3.
-- The owner reads aggregates and masked activity for staff. It never sees passwords, authenticator
-- secrets, session digests or customer credentials. zk_command_staff only executes its functions.
BEGIN;
CREATE ROLE zk_command_owner NOLOGIN;
CREATE ROLE zk_command_staff NOLOGIN;
CREATE SCHEMA command AUTHORIZATION zk_command_owner;
REVOKE ALL ON SCHEMA command FROM PUBLIC;
GRANT USAGE ON SCHEMA identity, verify, payments, staff TO zk_command_owner;
GRANT SELECT (id, created_at) ON identity.customer TO zk_command_owner;
GRANT SELECT (customer_id, username) ON identity.customer_profile TO zk_command_owner;
GRANT SELECT (customer_id, tier) ON verify.customer_tier TO zk_command_owner;
GRANT SELECT (customer_id, kind, actor, request_key, from_tier, to_tier, fixture, extra_fixture, reason,
              occurred_at, decided_by) ON verify.event TO zk_command_owner;
GRANT SELECT (code, label) ON verify.fixture TO zk_command_owner;
GRANT SELECT (id, customer_id, amount_kobo, state, decided_at) ON payments.payment TO zk_command_owner;
GRANT SELECT (payment_id, delta_kobo) ON payments.entry TO zk_command_owner;
GRANT SELECT (id, customer_id, amount_kobo, state, hold, created_at, settled_at) ON payments.bill TO zk_command_owner;
GRANT SELECT (bill_id, delta_kobo) ON payments.bill_entry TO zk_command_owner;
GRANT SELECT (id, customer_id, kind, amount_kobo, created_at) ON payments.movement TO zk_command_owner;
GRANT SELECT (movement_id, delta_kobo) ON payments.movement_entry TO zk_command_owner;
GRANT SELECT (id, status) ON payments.savings_goal TO zk_command_owner;
GRANT SELECT (id, status) ON payments.loan TO zk_command_owner;
GRANT SELECT (loan_id, amount_kobo, paid_kobo) ON payments.loan_installment TO zk_command_owner;
GRANT SELECT (id, actor_id, occurred_at, operation, permission, target, outcome, reason, subject)
    ON staff.access_audit TO zk_command_owner;
GRANT SELECT (actor_id, username) ON staff.credential TO zk_command_owner;
GRANT EXECUTE ON FUNCTION staff.actor_with(bytea, text, boolean),
    staff.append_audit(uuid, uuid, text, text, text, text, text, text) TO zk_command_owner;
GRANT EXECUTE ON FUNCTION verify.staff_decision(uuid, uuid, boolean, text, uuid) TO zk_command_owner;
COMMIT;
