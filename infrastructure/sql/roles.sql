-- Database roles for DevLance. Run ONCE per database server by an administrator
-- (locally this runs automatically from docker-compose; for staging/production see
-- docs/deployment.md). Passwords are supplied as psql variables, never stored in this file.
--
--   devlance_migrator : owns the schema, runs migrations. Never used by the running app.
--   devlance_app      : the API. Not the owner, NOBYPASSRLS -> subject to row-level security.
--   devlance_worker   : background worker. Not the owner, NOBYPASSRLS, explicit worker policies.

CREATE ROLE devlance_migrator LOGIN PASSWORD :'migrator_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE devlance_app      LOGIN PASSWORD :'app_password'      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE devlance_worker   LOGIN PASSWORD :'worker_password'   NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

-- Bound runaway queries from the application roles.
ALTER ROLE devlance_app    SET statement_timeout = '15s';
ALTER ROLE devlance_app    SET idle_in_transaction_session_timeout = '30s';
ALTER ROLE devlance_worker SET statement_timeout = '5min';
