#!/bin/bash
# Free hosting (one Render free web service): run migrations, then the job worker and the API
# side by side in one container. They stay separate processes so each keeps its own database
# role (devlance_worker / devlance_app). If either exits, the container exits and Render restarts
# it.
set -euo pipefail

echo "[entrypoint] applying migrations and job-queue schema"
npm run db:deploy:prod

echo "[entrypoint] checking storage bucket and CORS"
node dist/cli/setup-storage.js || echo "[entrypoint] storage setup failed; configure CORS in the provider"

node dist/worker.js &
worker=$!
node dist/server.js &
server=$!

stop() { kill -TERM "$worker" "$server" 2>/dev/null || true; }
trap stop TERM INT

status=0
wait -n "$worker" "$server" || status=$?
stop
wait || true
exit "$status"
