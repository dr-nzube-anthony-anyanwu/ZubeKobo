-- Privileged opt-in prerequisite after identity V2. No runtime login or profile reads.
BEGIN;
CREATE ROLE zk_finance_owner NOLOGIN;
CREATE SCHEMA finance AUTHORIZATION zk_finance_owner;
REVOKE ALL ON SCHEMA finance FROM PUBLIC;
GRANT USAGE ON SCHEMA identity TO zk_finance_owner;
GRANT REFERENCES (customer_id) ON identity.customer_profile TO zk_finance_owner;
COMMIT;
