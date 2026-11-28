#!/bin/sh
# Worker container: update malware signatures, start clamd, wait until it answers, then run the
# job worker. freshclam keeps signatures current in the background.
set -eu

echo "[entrypoint] updating ClamAV signatures"
freshclam --stdout --foreground=true || echo "[entrypoint] freshclam failed; using any existing signatures"

echo "[entrypoint] starting clamd"
clamd

i=0
until printf 'zPING\0' | timeout 2 bash -c 'cat > /dev/tcp/127.0.0.1/3310' 2>/dev/null; do
  i=$((i + 1))
  if [ "$i" -gt 120 ]; then echo "[entrypoint] clamd did not start"; exit 1; fi
  sleep 2
done
echo "[entrypoint] clamd is accepting connections"

freshclam --daemon --checks=12 || true

exec node dist/worker.js
