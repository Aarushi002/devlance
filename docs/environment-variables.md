# Environment Variables

Secrets are entered only in the hosting providers' secret settings (Render → Environment, Cloudflare
Pages → Settings → Environment variables, GitHub → Settings → Environments). Never paste them into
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
| `MIGRATION_DATABASE_URL` | Owner role for migrations, queue setup, seed, admin CLI. Never set on the API service | deploy pipeline only | **yes** | as above | CI/deploy | yes |
| `SHADOW_DATABASE_URL` | Prisma shadow DB for creating migrations | dev only | yes (local) | local Docker | dev | — |
| `DATABASE_POOL_MAX` | Connection pool size | no (`10`) | no | — | all | — |
| `BETTER_AUTH_SECRET` | Signs cookies, encrypts TOTP secrets (≥ 32 random bytes) | yes | **yes** | generate locally | all (unique per env) | yes; rotating signs everyone out |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google sign-in | optional (both or neither) | secret: yes | Google Cloud Console → Credentials | staging, prod | yes |
| `S3_ENDPOINT` / `S3_PUBLIC_ENDPOINT` | Storage API endpoint (R2: `https://<account>.r2.cloudflarestorage.com`) | yes | no | Cloudflare R2 | all | — |
| `S3_REGION` | `auto` for R2 | yes | no | — | all | — |
| `S3_BUCKET` | Private bucket name | yes | no | — | all | — |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Bucket-scoped R2 API token | yes | **yes** | Cloudflare R2 → Manage API tokens (Object Read & Write, this bucket only) | all | yes |
| `S3_FORCE_PATH_STYLE` | `true` for SeaweedFS/R2 | no | no | — | all | — |
| `EMAIL_TRANSPORT` | `smtp` (local), `resend` (production), `log` (tests) | yes | no | — | all | — |
| `SMTP_URL` | Mailpit locally | when smtp | no | — | dev | — |
| `RESEND_API_KEY` | Sending-only API key | when resend | **yes** | Resend → API Keys | staging, prod | yes |
| `EMAIL_FROM` | Verified sender, e.g. `DevLance <no-reply@example.com>` | yes | no | Resend verified domain | all | — |
| `CLAMAV_HOST` / `CLAMAV_PORT` | clamd address | yes | no | — | all | — |
| `SENTRY_DSN` | Error reporting (not yet wired, KI) | no | no (DSNs are public) | Sentry project | staging, prod | — |
| `TRUST_PROXY_HOPS` | Proxies in front of the API (Render behind Cloudflare: `2`) | yes in prod | no | — | prod | — |

## Web (`apps/web`) — public values only

Only variables prefixed `VITE_PUBLIC_` reach the browser (enforced by Vite `envPrefix`, Semgrep and
the bundle scanner). Never put a secret in one.

| Variable | Purpose |
|---|---|
| `VITE_PUBLIC_API_URL` | API origin (empty locally: same origin through the dev proxy) |
| `VITE_PUBLIC_SITE_URL` | Canonical site URL for SEO tags |
| `VITE_PUBLIC_SENTRY_DSN` | Public Sentry DSN (optional) |
| `VITE_PUBLIC_GOOGLE_ENABLED` | `true` to show "Continue with Google" |

## Local Docker (`.env` in the repository root)

`LOCAL_POSTGRES_SUPERUSER_PASSWORD`, `LOCAL_MIGRATOR_PASSWORD`, `LOCAL_APP_PASSWORD`,
`LOCAL_WORKER_PASSWORD` — local-only placeholders for containers bound to 127.0.0.1.
