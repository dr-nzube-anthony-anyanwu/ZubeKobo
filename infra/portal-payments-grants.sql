-- Grant-only, repeatable. After payments V1, before portal V2: the portal balance includes transfers.
BEGIN;
GRANT USAGE ON SCHEMA payments TO zk_portal_owner;
GRANT EXECUTE ON FUNCTION payments.posted_balance(uuid, uuid) TO zk_portal_owner;
COMMIT;
