#!/bin/sh
# Backup and restore drill (Octacer check 15) against the LOCAL docker-compose database.
# 1. pg_dump the dev database (custom format), 2. restore it into the isolated `devlance_restore`
# database, 3. verify row counts, foreign keys, RLS policies and an application query.
# The restore target is a scratch database that exists only for this drill.
set -eu
COMPOSE="docker compose -f $(dirname "$0")/../docker-compose.yml"
SRC=devlance
DST=devlance_restore
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
DUMP=/tmp/devlance-$STAMP.dump

echo "== 1. Backup ($SRC) =="
$COMPOSE exec -T postgres pg_dump -U postgres -d "$SRC" --format=custom --no-owner --file="$DUMP"
$COMPOSE exec -T postgres sh -c "ls -l $DUMP | awk '{print \"dump size:\", \$5, \"bytes\"}'"

echo "== 2. Restore into isolated database ($DST) =="
$COMPOSE exec -T postgres psql -U postgres -v ON_ERROR_STOP=1 -q -d postgres \
  -c "DROP DATABASE IF EXISTS $DST WITH (FORCE)" \
  -c "CREATE DATABASE $DST OWNER devlance_migrator" \
  -c "GRANT CONNECT ON DATABASE $DST TO devlance_app, devlance_worker"
$COMPOSE exec -T postgres pg_restore -U postgres -d "$DST" --no-owner --role=devlance_migrator --exit-on-error "$DUMP"

echo "== 3. Verify =="
COUNTS="SELECT string_agg(t || '=' || n, ' ' ORDER BY t) FROM (
  SELECT 'users' t, count(*) n FROM users UNION ALL SELECT 'jobs', count(*) FROM jobs UNION ALL
  SELECT 'proposals', count(*) FROM proposals UNION ALL SELECT 'contracts', count(*) FROM contracts UNION ALL
  SELECT 'milestones', count(*) FROM milestones UNION ALL SELECT 'messages', count(*) FROM messages UNION ALL
  SELECT 'reviews', count(*) FROM reviews UNION ALL SELECT 'notifications', count(*) FROM notifications UNION ALL
  SELECT 'audit_logs', count(*) FROM audit_logs UNION ALL SELECT 'files', count(*) FROM files UNION ALL
  SELECT 'migrations', count(*) FROM _prisma_migrations) x"
A=$($COMPOSE exec -T postgres psql -U postgres -d "$SRC" -At -c "$COUNTS")
B=$($COMPOSE exec -T postgres psql -U postgres -d "$DST" -At -c "$COUNTS")
echo "source : $A"
echo "restore: $B"
[ "$A" = "$B" ] || { echo "FAIL: row counts differ"; exit 1; }

FK=$($COMPOSE exec -T postgres psql -U postgres -d "$DST" -At -c "SELECT count(*) FROM pg_constraint WHERE contype IN ('f','c') AND NOT convalidated")
[ "$FK" = "0" ] || { echo "FAIL: $FK constraints not validated"; exit 1; }
ORPHANS=$($COMPOSE exec -T postgres psql -U postgres -d "$DST" -At -c "SELECT count(*) FROM proposals p LEFT JOIN jobs j ON j.id = p.job_id WHERE j.id IS NULL")
[ "$ORPHANS" = "0" ] || { echo "FAIL: orphaned rows"; exit 1; }
RLS=$($COMPOSE exec -T postgres psql -U postgres -d "$DST" -At -c "SELECT count(*) FROM pg_class WHERE relrowsecurity")
POLICIES=$($COMPOSE exec -T postgres psql -U postgres -d "$DST" -At -c "SELECT count(*) FROM pg_policies")
echo "constraints validated, no orphans, RLS tables=$RLS, policies=$POLICIES"
SRC_RLS=$($COMPOSE exec -T postgres psql -U postgres -d "$SRC" -At -c "SELECT count(*) FROM pg_class WHERE relrowsecurity")
SRC_POL=$($COMPOSE exec -T postgres psql -U postgres -d "$SRC" -At -c "SELECT count(*) FROM pg_policies")
[ "$RLS" = "$SRC_RLS" ] && [ "$POLICIES" = "$SRC_POL" ] || { echo "FAIL: RLS tables or policies differ from source ($SRC_RLS/$SRC_POL)"; exit 1; }

# Application-level check as the restricted runtime role: RLS must still fail closed, and a
# participant context must see exactly their own contracts.
ANON=$($COMPOSE exec -T postgres psql -U postgres -d "$DST" -At -c "SET ROLE devlance_app" -c "SELECT count(*) FROM messages" | grep -E '^[0-9]+$' | tail -1)
CLIENT=$($COMPOSE exec -T postgres psql -U postgres -d "$DST" -At -c "SELECT id FROM users WHERE email = 'client.a@devlance.test'")
OWN=$($COMPOSE exec -T postgres psql -U postgres -d "$DST" -At -c "SET ROLE devlance_app" -c "BEGIN" -c "SELECT set_config('app.user_id', '$CLIENT', true) IS NOT NULL" -c "SELECT count(*) FROM contracts" -c "COMMIT" | grep -E '^[0-9]+$' | tail -1)
EXPECTED=$($COMPOSE exec -T postgres psql -U postgres -d "$DST" -At -c "SELECT count(*) FROM contracts WHERE client_id = '$CLIENT' OR freelancer_id = '$CLIENT'")
[ "$OWN" = "$EXPECTED" ] || { echo "FAIL: participant sees $OWN contracts, expected $EXPECTED"; exit 1; }
echo "app role without context sees messages=$ANON; client.a sees contracts=$OWN"
[ "$ANON" = "0" ] || { echo "FAIL: RLS not enforced after restore"; exit 1; }

$COMPOSE exec -T postgres rm -f "$DUMP"
echo "RESTORE DRILL PASSED ($STAMP)"
