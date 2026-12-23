-- Grant-only, repeatable. The runtime login may switch into the staff sign-in and Command roles but
-- never inherits them, so demo and customer queries cannot reach staff functions.
BEGIN;
GRANT zk_staff_auth TO zk_runtime WITH INHERIT FALSE, SET TRUE;
GRANT zk_command_staff TO zk_runtime WITH INHERIT FALSE, SET TRUE;
COMMIT;
