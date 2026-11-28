# Troubleshooting

## Docker Desktop will not start ("Docker Desktop encountered an unexpected error")

On this Windows build Docker Desktop sometimes leaves stale socket files behind and then cannot
start. Docker's own error dialog offers "Reset to factory defaults" — **do not choose it**, it
deletes your containers and data. Instead, quit Docker Desktop and run:

```powershell
wsl --shutdown; $ts = Get-Date -Format yyyyMMddHHmmss; foreach ($d in @("$env:LOCALAPPDATA\Docker\run", "$env:LOCALAPPDATA\docker-secrets-engine")) { if (Test-Path $d) { Rename-Item $d ((Split-Path $d -Leaf) + ".stale-$ts") } }; Start-Process "C:\Program Files\Docker\Docker\Docker Desktop.exe"
```

This only moves runtime socket folders aside; Docker recreates them. The `.stale-*` folders can be
deleted after a restart.

## `npm test` fails at "prisma migrate deploy"

The Docker services are not running or the `devlance_test` database does not exist. Run
`npm run services:up`. If the Postgres volume was created before the init script existed, recreate
it (this deletes local data): `docker compose down -v` then `npm run services:up`.

## Uploads stay "Checking"

The worker or ClamAV is not running. Check `docker compose ps` (ClamAV must be "healthy"; the first
start takes several minutes) and that `npm run dev` shows the worker started.

## "Too many requests" when signing in locally

The sign-in limit is 5 attempts per minute per address. Wait a minute.

## Vite shows "Outdated Optimize Dep" (504) once after installing packages

Reload the page; Vite re-optimises dependencies on first use.

## Admin pages say two-factor authentication is required

By design. Sign in as the admin, open Settings → Security, set up an authenticator app, then return.
