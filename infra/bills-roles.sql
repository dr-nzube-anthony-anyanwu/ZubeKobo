-- Privileged prerequisite for payments V2 (bills). A service role for the provider worker:
-- it finishes already-authorized bill payments without any customer session or cookie.
CREATE ROLE zk_bills_worker NOLOGIN;
