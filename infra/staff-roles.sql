-- Privileged prerequisite for isolated staff migrations. No staff user is created.
BEGIN;
CREATE ROLE zk_staff_owner NOLOGIN;
CREATE ROLE zk_staff_audit_writer NOLOGIN;
CREATE SCHEMA staff AUTHORIZATION zk_staff_owner;
REVOKE ALL ON SCHEMA staff FROM PUBLIC;
COMMIT;
