# Deployment Strategy

> Status: **strategy only.** Nothing has been deployed. Prices are estimates gathered from memory of
> provider pricing and **must be re-verified on the official pricing pages before any purchase**.
> No paid service will be activated without the owner's explicit approval.

## 1. Target topology

```mermaid
flowchart TB
  U[Users] --> DNS[Cloudflare DNS + TLS]
  DNS -->|www.devlance.example| PAGES[Cloudflare Pages<br/>apps/web dist]
  DNS -->|api.devlance.example| RENDER[Render web service<br/>Docker: API + Socket.IO]
  RENDER --> PG[(Render PostgreSQL<br/>private network)]
  WORKER[Render background worker<br/>Docker: worker + clamd] --> PG
  RENDER --> R2[(Cloudflare R2<br/>private buckets: files, backups)]
  WORKER --> R2
  WORKER --> RESEND[Resend]
  RENDER --> SENTRY[Sentry]
  WORKER --> SENTRY
  GH[GitHub Actions] -->|deploy hook after checks| RENDER
  GH -->|wrangler pages deploy| PAGES
```

Web and API live on sibling subdomains of one registered domain, so the session cookie is first-party
(`SameSite=Lax`) and WebSockets connect straight to the API. A domain is needed from **staging** onward
(not for local development).

## 2. Environments

| Environment | Web | API / worker | Database | Storage | Email |
|---|---|---|---|---|---|
| local | Vite dev server :5173 | `tsx watch` :4000 + worker | Docker Postgres | MinIO | Mailpit |
| test (CI) | — | in-process | Postgres service container | MinIO container | captured |
| staging | Pages preview branch | Render (smallest paid or free tier) | separate Render Postgres | separate R2 buckets | Resend (test domain) |
| production | Pages production | Render | Render Postgres (paid, backups) | R2 | Resend (verified domain) |

Every environment has its own secrets, database, buckets and auth secret. No credential is shared.

## 3. Budget analysis (≤ ₹3,000–5,000 ≈ US$35–60 per month)

ClamAV's signature database needs roughly 1–1.5 GB RAM, which drives the worker size.

| Option | Production estimate | Notes |
|---|---|---|
| **A (recommended)** API on a small instance + worker with clamd on a ~2 GB instance + small paid Postgres | ≈ $7 + $25 + $7–19 ≈ **$39–51** | Fits budget; staging on free tiers / on demand |
| B: API + worker + clamd in one ~2 GB instance + small Postgres | ≈ $25 + $7–19 ≈ **$32–44** | Cheapest; a scan spike shares CPU with the API |
| C: A + always-on paid staging | ≈ $70–90 | Above budget; staging could instead be created only for release testing |

Fixed small costs: domain ≈ ₹800–1,500/year; R2 free up to 10 GB; Resend free tier (~3,000 emails/month);
Sentry free developer tier; Cloudflare Pages free tier (commercial use permitted); GitHub free private
repositories (GitHub secret scanning for private repos requires a paid plan — gitleaks in CI covers this).

## 4. Backups (summary — full runbook in `docs/backup-and-recovery.md`, Phase 10)

1. Provider-managed daily backups / point-in-time recovery on the paid Render Postgres plan
   (retention depends on plan — to be verified).
2. Independent nightly `pg_dump` by the worker, encrypted with an **age public key** (private key held
   offline by the owner), uploaded to a separate private R2 bucket with a 30-day lifecycle rule. This
   meets the 30-day retention target regardless of the database plan.
3. Backup job failure → Sentry alert + admin notification.
4. Restore drill: decrypt → `pg_restore` into an isolated database → automated verification script
   (row counts, FK integrity, smoke workflows). Local drill in Phase 9; managed staging drill in Phase 10
   (launch gate 5).

## 5. Release process

1. PR → CI (lint, typecheck, unit, integration, build, bundle secret scan, gitleaks, npm audit, Semgrep,
   E2E smoke).
2. Merge to `main` → deploy to staging automatically → migrations (`prisma migrate deploy` as migrator)
   → health check → smoke tests.
3. Production deploy is a manual, approval-gated GitHub environment.
4. Rollback: redeploy previous image on Render and previous Pages deployment (both one click); schema is
   backward compatible by the expand/contract rule.

Owner steps (accounts, DNS, secrets) will be written as beginner-friendly checklists when Phase 10 starts.
