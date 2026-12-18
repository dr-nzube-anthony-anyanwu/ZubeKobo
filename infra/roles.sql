-- Executed once by the official image on an empty volume. No application tables here.
BEGIN;
CREATE ROLE zk_migrator LOGIN;
CREATE ROLE zk_runtime LOGIN;
DO $roles$
BEGIN
    EXECUTE format('ALTER ROLE zk_migrator PASSWORD %L', pg_read_file('/run/secrets/migrator'));
    EXECUTE format('ALTER ROLE zk_runtime PASSWORD %L', pg_read_file('/run/secrets/runtime'));
END
$roles$;
REVOKE ALL ON DATABASE zubekobo FROM PUBLIC;
GRANT CONNECT ON DATABASE zubekobo TO zk_migrator, zk_runtime;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO zk_migrator;
GRANT USAGE ON SCHEMA public TO zk_runtime;
COMMIT;
