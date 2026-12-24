-- Phase I: a separate staff permission to review PIN recovery requests and security activity.
ALTER TABLE staff.permission DROP CONSTRAINT permission_permission_check,
    ADD CONSTRAINT permission_permission_check CHECK (permission IN ('OVERVIEW_READ', 'AUDIT_READ', 'VERIFY_REVIEW', 'SECURITY_REVIEW'));
ALTER TABLE staff.access_audit DROP CONSTRAINT access_audit_permission_check,
    ADD CONSTRAINT access_audit_permission_check CHECK (permission IN ('OVERVIEW_READ', 'AUDIT_READ', 'VERIFY_REVIEW', 'SECURITY_REVIEW', 'NONE'));
