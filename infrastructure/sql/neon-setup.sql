-- One-time database setup for the free Neon hosting (docs/deployment.md).
-- Run it in the Neon SQL editor as the project's default owner role. Replace the three password
-- placeholders in the editor only (long random values); never save them in this file.
-- Same roles as infrastructure/sql/roles.sql: none of them can bypass row-level security.

-- PART 1: run against the default database (neondb).
CREATE ROLE devlance_migrator LOGIN PASSWORD 'REPLACE_MIGRATOR_PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE devlance_app      LOGIN PASSWORD 'REPLACE_APP_PASSWORD'      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE devlance_worker   LOGIN PASSWORD 'REPLACE_WORKER_PASSWORD'   NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
ALTER ROLE devlance_app    SET statement_timeout = '15s';
ALTER ROLE devlance_app    SET idle_in_transaction_session_timeout = '30s';
ALTER ROLE devlance_worker SET statement_timeout = '5min';
-- PG16+: the creator needs SET on the role to hand ownership over; revoked at the end.
GRANT devlance_migrator TO CURRENT_USER WITH SET TRUE;
CREATE DATABASE devlance OWNER devlance_migrator;

-- PART 2: switch the editor to the new `devlance` database, then run:
REVOKE ALL ON DATABASE devlance FROM PUBLIC;
GRANT CONNECT ON DATABASE devlance TO devlance_app, devlance_worker;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO devlance_migrator;

-- PART 3: switch back to neondb, then run:
REVOKE devlance_migrator FROM CURRENT_USER;

-- Check: every row must show rolbypassrls = false.
SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname LIKE 'devlance_%';
