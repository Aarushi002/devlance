# Deployment

> Status: **configuration written, nothing deployed.** Prices were checked on the providers' pricing
> pages on 2026-11-28 and are estimates; confirm them in each dashboard before approving. No paid
> service is activated without the owner's explicit approval.

## 1. Topology (no custom domain)

The owner chose not to buy a domain, so everything is served from free provider hostnames.

```mermaid
flowchart TB
  U[Browser] -->|https://devlance.vercel.app| VERCEL[Vercel Hobby<br/>static site + rewrites]
  VERCEL -->|/api/* and /socket.io/* rewritten| RENDER[Render web service<br/>devlance-api.onrender.com]
  RENDER --> PG[(Render PostgreSQL 17<br/>private network only)]
  WORKER[Render background worker<br/>worker + clamd] --> PG
  RENDER --> R2[(Cloudflare R2<br/>private bucket)]
  WORKER --> R2
  U -->|presigned upload/download| R2
  WORKER --> GMAIL[Gmail SMTP<br/>dedicated account]
```

- **One origin for the browser.** Vercel rewrites `/api/*` and `/socket.io/*` to the Render API,
  so the browser only ever talks to `https://<project>.vercel.app`. The session cookie is
  first-party there. Without this, the site and API would be on two different registrable domains,
  and browsers that block third-party cookies would break sign-in.
- **Real-time** uses Socket.IO long-polling through the rewrite; Vercel rewrites do not carry
  WebSockets. The server pings every 15 s so each poll ends well inside proxy timeouts.
- **Email** goes through SMTP over TLS from a dedicated Gmail account (app password). Resend is not
  usable without an owned domain. Gmail allows roughly 500 messages per day, enough for a demo.
- `vercel.json` hard-codes the Render hostname `devlance-api.onrender.com`. If Render assigns a
  different one (the name may be taken), update both rewrites and redeploy.
- Configuration files: [`vercel.json`](../vercel.json), [`render.yaml`](../render.yaml) (Render
  Blueprint), [`Dockerfile`](../Dockerfile) (targets `api` and `worker`, the worker being the default).

## 2. Cost estimate (per month)

| Item | Plan | Estimate |
|---|---|---|
| Vercel | Hobby (non-commercial use only; Pro is needed once the site earns money) | $0 |
| Render API | `0.5c-512mb` (Singapore) | ≈ $7 |
| Render worker + ClamAV | `1c-2g` (ClamAV needs about 1.5 GB) | ≈ $25 |
| Render Postgres | `0.1c-256mb`, PostgreSQL 17 | ≈ $6 |
| Cloudflare R2 | free up to 10 GB storage (Cloudflare asks for a payment method to enable R2) | $0 |
| Gmail | a new free Google account used only for sending | $0 |

Total ≈ **US$38 per month**, inside the ₹3,000–5,000 budget.

## 3. Owner setup checklist

Secrets go only into provider dashboards. Never paste them into chat, issues or commits.

1. **Sending email account.**
   - Create a new Google account just for DevLance (keeps your personal address private).
   - Turn on 2-Step Verification, then create an **App password** (Google Account → Security).
   - The SMTP URL is `smtps://<address>:<app-password-without-spaces>@smtp.gmail.com:465`.
2. **Cloudflare R2.**
   - Create a private bucket, for example `devlance-files`. Do not enable public access.
   - Under the bucket's **Settings → CORS policy**, allow origin `https://<project>.vercel.app`,
     methods `PUT` and `GET`, header `content-type`, max age 600.
   - Under **Manage R2 API tokens**, create an **Object Read & Write** token for this bucket only.
3. **Vercel** (first, to learn the site's address).
   - Import the GitHub repository with the repository root as the root directory; `vercel.json`
     supplies the build settings. Name the project `devlance` if it is free.
   - Note the production address, for example `https://devlance.vercel.app`.
   - Leave `VITE_PUBLIC_API_URL` unset (same origin). Set `VITE_PUBLIC_SITE_URL` to the address.
4. **Render.**
   - Add a payment card, then **New → Blueprint** and choose this GitHub repository. Render reads
     `render.yaml` and creates `devlance-db`, `devlance-api`, `devlance-worker` and the
     `devlance-shared` environment group.
   - Check the API's address. If it is not `devlance-api.onrender.com`, update `vercel.json`.
   - The first API deploy fails its pre-deploy step until the database roles exist (step 5).
5. **Database roles** (one time).
   - In Render, open `devlance-db` → **Connect** and copy the connection strings into a local,
     uncommitted file. Do not paste them into chat.
   - Allow your IP temporarily under the database's **Access Control**, run
     `infrastructure/sql/roles.sql` with new strong passwords for `devlance_migrator`,
     `devlance_app` and `devlance_worker`, then remove your IP again.
   - If the Render database user is not allowed to `CREATE ROLE`, stop and report it (KI-018).
6. **Render environment values** (dashboard only). `<site>` is the Vercel address from step 3.

   | Where | Key | Value |
   |---|---|---|
   | `devlance-api` and `devlance-worker` | `API_PUBLIC_URL` | `https://<site>` (the API is reached through the site) |
   | both | `WEB_ORIGIN` | `https://<site>` |
   | `devlance-api` | `DATABASE_URL` | internal URL as `devlance_app` |
   | `devlance-api` | `MIGRATION_DATABASE_URL` | internal URL as `devlance_migrator` |
   | both | `WORKER_DATABASE_URL` | internal URL as `devlance_worker` |
   | `devlance-worker` | `DATABASE_URL` | internal URL as `devlance_worker` |
   | `devlance-shared` | `S3_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com` |
   | `devlance-shared` | `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | from step 2 |
   | `devlance-shared` | `SMTP_URL` | from step 1 |
   | `devlance-shared` | `EMAIL_FROM` | `DevLance <the Gmail address>` |

   - `BETTER_AUTH_SECRET` is generated by Render inside `devlance-shared`.
   - Google sign-in is optional: add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to `devlance-api`,
     use `https://<site>/api/auth/callback/google` as the redirect URI, and set
     `VITE_PUBLIC_GOOGLE_ENABLED=true` on Vercel.
7. **Redeploy** the API, then the Vercel site.
8. **First super admin.** Run `npm run admin:provision -w @devlance/api` from your computer with
   `MIGRATION_DATABASE_URL` set in your local shell, then enrol MFA at the first sign-in.

## 4. Verification after deployment (required before any "ready" claim)

- `https://<site>/api/v1/health/ready` returns 200 through the rewrite.
- Sign up, receive the verification email, sign in. The cookie is `Secure`, `HttpOnly` and scoped to
  the Vercel host.
- Real-time: a message from a second user appears without reloading (long-polling).
- Log the client IP the API sees (`req.ip`) and confirm `TRUST_PROXY_HOPS=2` yields the browser's IP,
  not a Vercel address. Rate limits depend on it.
- A second user cannot read the first user's records (repeat the access-control smoke tests).
- An uploaded file moves from quarantine to clean; the EICAR test file is rejected.
- Run the bundle secret scan against the deployed build and an OWASP ZAP baseline against the site.
- **Launch gate 5:** restore a Render backup into a separate database and run the verification
  script. Until this passes, the deployment is a demo and **NOT READY FOR PRODUCTION**.

## 5. Backups

- Render's Hobby workspace gives 3-day point-in-time recovery and 7-day logical backups for paid
  databases. That is shorter than the 30-day target.
- The independent nightly encrypted `pg_dump` to a separate R2 bucket is **not implemented yet**
  (KI-020).

## 6. Releases and rollback

- Pushes to `main` run CI on GitHub. Render and Vercel deploy `main` automatically after their own
  builds; Render runs `npm run db:deploy:prod` (migrations, then the job-queue schema) before
  switching traffic.
- Rollback: redeploy the previous Render deploy and promote the previous Vercel deployment. Schema
  changes follow expand/contract, so the previous release still works with the new schema.

## 7. Moving to a custom domain later

Buy a domain, point `www` at Vercel, switch email to Resend (`EMAIL_TRANSPORT=resend`,
`RESEND_API_KEY`), and update `API_PUBLIC_URL`, `WEB_ORIGIN`, the R2 CORS origin and the Google
redirect URI. The rewrites can stay.
