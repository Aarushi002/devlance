# Environment Variables

Secrets are entered only in the hosting providers' secret settings (Render → Environment, Vercel →
Project → Settings → Environment Variables, GitHub → Settings → Environments). Never paste them into
chat, issues or code. Values are validated at startup (`apps/api/src/config/env.ts`); the API refuses
to start with missing or placeholder secrets in production.

## API and worker (`apps/api`)

| Variable | Purpose | Required | Secret | Where to get it | Environments | Rotation |
|---|---|---|---|---|---|---|
| `NODE_ENV` | `development` / `test` / `production` | yes | no | — | all | — |
| `LOG_LEVEL` | Pino log level | no (`info`) | no | — | all | — |
| `PORT` | HTTP port | no (`4000`) | no | Render sets it | all | — |
| `API_PUBLIC_URL` | Public base URL of the API (auth callbacks) | yes | no | your domain, e.g. `https://api.example.com` | all | — |
| `WEB_ORIGIN` | The only allowed browser origin (CORS, CSRF) | yes | no | e.g. `https://www.example.com` | all | — |
| `DATABASE_URL` | Runtime connection as `devlance_app` | yes | **yes** | managed Postgres + `infrastructure/sql/roles.sql` | all | yes: change role password, update secret, redeploy |
| `WORKER_DATABASE_URL` | Worker connection as `devlance_worker` | yes (worker) | **yes** | as above | all | yes |
| `MIGRATION_DATABASE_URL` | Owner role for migrations, queue setup, seed, admin CLI. Set on the Render API service only because Render's pre-deploy step reads that service's environment; application code never reads it (KI-019) | deploy pipeline only | **yes** | as above | CI/deploy | yes |
| `SHADOW_DATABASE_URL` | Prisma shadow DB for creating migrations | dev only | yes (local) | local Docker | dev | — |
| `DATABASE_POOL_MAX` | Connection pool size | no (`10`) | no | — | all | — |
| `BETTER_AUTH_SECRET` | Signs cookies, encrypts TOTP secrets (≥ 32 random bytes) | yes | **yes** | Render generates it in the `devlance-shared` group; locally, generate it | all (unique per env) | yes; rotating signs everyone out |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google sign-in | optional (both or neither) | secret: yes | Google Cloud Console → Credentials | staging, prod | yes |
| `S3_ENDPOINT` / `S3_PUBLIC_ENDPOINT` | Storage API endpoint (R2: `https://<account>.r2.cloudflarestorage.com`) | yes | no | Cloudflare R2 | all | — |
| `S3_REGION` | `auto` for R2 | yes | no | — | all | — |
| `S3_BUCKET` | Private bucket name | yes | no | — | all | — |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Bucket-scoped R2 API token | yes | **yes** | Cloudflare R2 → Manage API tokens (Object Read & Write, this bucket only) | all | yes |
| `S3_FORCE_PATH_STYLE` | `true` for SeaweedFS/R2 | no | no | — | all | — |
| `EMAIL_TRANSPORT` | `smtp` (local, or production over `smtps://`), `resend` (production with an owned domain), `relay` (free hosting), `log` (tests) | yes | no | — | all | — |
| `SMTP_URL` | Mailpit locally; in production `smtps://<gmail>:<app-password>@smtp.gmail.com:465` | when smtp | **yes** in production | Google Account → App passwords | dev, prod | yes: revoke the app password |
| `RESEND_API_KEY` | Sending-only API key | when resend | **yes** | Resend → API Keys | staging, prod | yes |
| `EMAIL_FROM` | Verified sender, e.g. `DevLance <no-reply@example.com>` | yes | no | Resend verified domain | all | — |
| `FILE_SCANNING` | `clamav` (default) or `disabled` (free hosting: images only, no scan) | no | no | — | all | — |
| `MAIL_RELAY_URL` | Signed relay endpoint when `EMAIL_TRANSPORT=relay` (`https://<site>/api/mail-relay`) | when relay | no | — | prod (free) | — |
| `MAIL_RELAY_SECRET` | HMAC key shared by the API and the Vercel relay (≥ 32 chars) | when relay | **yes** | generate locally | prod (free) | yes: change on both sides |
| `CLAMAV_HOST` / `CLAMAV_PORT` | clamd address | yes | no | — | all | — |
| `SENTRY_DSN` | Error reporting (not yet wired, KI) | no | no (DSNs are public) | Sentry project | staging, prod | — |
| `TRUST_PROXY_HOPS` | Proxies in front of the API (Vercel rewrite + Render: `2`; Render alone: `1`) | yes in prod | no | — | prod | — |

## Web (`apps/web`) — public values only

Only variables prefixed `VITE_PUBLIC_` reach the browser (enforced by Vite `envPrefix`, Semgrep and
the bundle scanner). Never put a secret in one.

| Variable | Purpose |
|---|---|
| `VITE_PUBLIC_API_URL` | API origin. Empty locally and on Vercel: same origin through the dev proxy or the Vercel rewrite |
| `VITE_PUBLIC_SITE_URL` | Canonical site URL for SEO tags |
| `VITE_PUBLIC_SENTRY_DSN` | Public Sentry DSN (optional) |
| `VITE_PUBLIC_GOOGLE_ENABLED` | `true` to show "Continue with Google" |

## Local Docker (`.env` in the repository root)

`LOCAL_POSTGRES_SUPERUSER_PASSWORD`, `LOCAL_MIGRATOR_PASSWORD`, `LOCAL_APP_PASSWORD`,
`LOCAL_WORKER_PASSWORD` — local-only placeholders for containers bound to 127.0.0.1.
