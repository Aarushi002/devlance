# Deployment

> Status: **demo deployed on free plans** (owner decision 2026-11-28: no custom domain, no paid
> services). This is a **reduced demo**, not suitable for real users, and is **NOT READY FOR
> PRODUCTION**. Free-tier limits were checked on the providers' sites on 2026-11-28.

## 1. Topology

```mermaid
flowchart TB
  U[Browser] -->|https://devlance-nu.vercel.app| VERCEL[Vercel Hobby<br/>static site + rewrites + mail relay]
  VERCEL -->|/api/* and /socket.io/* rewritten| FN[Neon Function 'api'<br/>Express + Socket.IO behind a fetch adapter<br/>job worker as a child process]
  FN --> PG[(Neon Postgres 17<br/>database devlance, Singapore)]
  FN --> B2[(Backblaze B2<br/>private bucket)]
  U -->|presigned upload/download| B2
  FN -->|signed HTTPS POST /api/mail-relay| VERCEL
  VERCEL -->|SMTP over TLS| GMAIL[Gmail<br/>dedicated account]
  CRON[Neon trigger 'wake'<br/>every 10 min] --> FN
```

| Piece | Service | Notes |
|---|---|---|
| Website | Vercel Hobby, project `devlance` | `vercel.json`: build, security headers, rewrites |
| API + worker | Neon Function `api` (Node 24, 2 GB) | `neon.ts`; entry `apps/api/src/neon-function.ts` |
| Database | Neon Postgres 17, database `devlance` | roles from `infrastructure/sql/neon-setup.sql` |
| Files | Backblaze B2 `devlance-files-a8327249` (`us-east-005`) | private; $0 caps; latest version only |
| Email | Vercel function `api/mail-relay.js` → Gmail | signed with `MAIL_RELAY_SECRET` |

### How the API runs on Neon Functions

Neon Functions call a web-standard `fetch(request)` handler, and each isolate is a full Node.js
process. `apps/api/src/neon-function.ts`:

1. Replaces Neon's injected `DATABASE_URL` (owner role, can bypass RLS) with the restricted
   `DEVLANCE_DATABASE_URL` / `DEVLANCE_WORKER_DATABASE_URL` secrets before any module loads.
2. Starts the unchanged Express + Socket.IO server on a loopback port and forwards each request.
3. Forks the job worker as a child process so it keeps the `devlance_worker` role.
4. Accepts `POST /__neon/trigger` only with Neon's trigger headers (Neon strips client-supplied
   `x-neon-*` headers), holding the isolate ~50 s so queued jobs run.

Build and deploy (from the repository root):

```bash
npm run build:neon -w @devlance/api
neon deploy --env .env.neon-function   # gitignored secrets file
```

Migrations are not run by the function. Run them with the migrator URL (see §3).

### What the free setup gives up

- **No malware scanning** (`FILE_SCANNING=disabled`): uploads limited to magic-byte-verified PNG,
  JPEG and WebP images (KI-023).
- **Cold starts:** an idle function is evicted; the next request boots it (~2 s measured).
- **Real-time** uses Socket.IO long-polling (Vercel rewrites carry no WebSockets). Socket.IO keeps
  session state per process, so if Neon runs several isolates under load some live updates can be
  missed (KI-024).
- **Limits:** Neon Functions free plan 10 active / 400 waiting capacity-hours and 1M invocations
  per month; Neon Postgres 1 GB; B2 10 GB stored and 1 GB downloaded per day; Gmail ~500 emails/day.
- **Backups:** only Neon's restore window; no nightly encrypted dump (KI-020).

## 2. Configuration

### Neon Function secrets (`.env.neon-function`, gitignored)

`API_PUBLIC_URL`, `WEB_ORIGIN` (both `https://devlance-nu.vercel.app`), `DEVLANCE_DATABASE_URL`,
`DEVLANCE_WORKER_DATABASE_URL`, `BETTER_AUTH_SECRET`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`,
`S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` (the bucket-limited `devlance-api` B2 key, never the
master key), `MAIL_RELAY_URL`, `MAIL_RELAY_SECRET`, `EMAIL_FROM`.

### Vercel environment variables (Production)

| Key | Value |
|---|---|
| `VITE_PUBLIC_SITE_URL` | `https://devlance-nu.vercel.app` (public) |
| `MAIL_RELAY_SECRET` | same value as in `.env.neon-function` |
| `SMTP_URL` | `smtps://<gmail-user>%40gmail.com:<app-password-without-spaces>@smtp.gmail.com:465` |
| `EMAIL_FROM` | `DevLance <the Gmail address>` |

`vercel.json` hard-codes the function URL in both rewrites. It changes only if the function is
recreated or deployed to another branch.

### Backblaze CORS

B2's web UI cannot allow browser uploads, and the master key is rejected by the S3-compatible API.
Run `node scripts/set-storage-cors.mjs <bucket> <web-origin>` once with the master key (hidden
input), then regenerate the master key.

## 3. Database setup and migrations

1. `infrastructure/sql/neon-setup.sql` creates `devlance_migrator`, `devlance_app`,
   `devlance_worker` (none can bypass RLS) and the `devlance` database.
2. Run migrations and the job-queue schema with the migrator URL, for example from the Docker
   image (Prisma's schema engine needs OpenSSL and a longer connect timeout for a sleeping Neon
   compute: add `&connect_timeout=30` to the URLs):

   ```bash
   docker build -t devlance-free .
   docker run --rm --user root --env-file <migrate env file> devlance-free \
     sh -c "apt-get update -qq && apt-get install -y -qq openssl && su node -s /bin/sh -c 'npm run db:deploy:prod'"
   ```

Verified on 2026-11-28: 9 migrations applied; RLS enabled on 14 tables with 37 policies; the app
role sees 0 users without a user context and cannot create tables or delete audit logs.

## 4. Verification after deployment

- `https://devlance-nu.vercel.app/api/v1/health/ready` returns 200.
- Sign up, receive the verification email from the Gmail account, sign in. The cookie is `Secure`,
  `HttpOnly` and scoped to the Vercel host.
- A second user cannot read the first user's records.
- A message from a second user appears without reloading (long-polling).
- A PNG upload becomes available; a PDF upload is refused with the "images only" message.
- `POST /api/mail-relay` without a valid signature returns 401.
- Confirm the client IP the API sees and set `TRUST_PROXY_HOPS` accordingly (KI-021).
- Bundle secret scan against the deployed build; OWASP ZAP baseline against the site.
- **Launch gate 5:** restore from Neon's history into a branch and run the verification script.

## 5. Moving to paid hosting later

The Dockerfile keeps the `api`, `worker` (with ClamAV) and combined `free` targets. With paid
hosting: run API and worker as separate services, set `FILE_SCANNING=clamav`, move email to Resend
with an owned domain, add the nightly encrypted backup, and use a custom domain so the API and site
share a registrable domain.
