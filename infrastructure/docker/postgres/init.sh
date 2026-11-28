#!/bin/sh
# Runs once when the local Postgres volume is first created. Creates the three application roles
# and the dev / test / shadow / restore-drill databases, all owned by the migrator role.
set -eu
psql -v ON_ERROR_STOP=1 --username postgres --dbname postgres \
  -v migrator_password="$DEVLANCE_MIGRATOR_PASSWORD" \
  -v app_password="$DEVLANCE_APP_PASSWORD" \
  -v worker_password="$DEVLANCE_WORKER_PASSWORD" \
  -f /devlance/roles.sql

for db in devlance devlance_test devlance_shadow devlance_restore; do
  psql -v ON_ERROR_STOP=1 --username postgres --dbname postgres -c "CREATE DATABASE $db OWNER devlance_migrator"
  psql -v ON_ERROR_STOP=1 --username postgres --dbname "$db" <<SQL
REVOKE ALL ON DATABASE $db FROM PUBLIC;
GRANT CONNECT ON DATABASE $db TO devlance_app, devlance_worker;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO devlance_migrator;
SQL
done
