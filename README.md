# DevLance

A marketplace for web, mobile and software development work. Clients post scoped jobs, developers
send proposals, and the work runs through contracts, milestones, deliverables and two-way reviews.
DevLance is a provisional name; brand and company details live in
[`packages/shared/src/brand.ts`](packages/shared/src/brand.ts).

> **Status: in development — NOT READY FOR PRODUCTION.** See
> [`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md) and the
> [security acceptance matrix](docs/security/security-checklist.md).

## Stack

| Layer | Technology |
|---|---|
| Web | React 19, TypeScript (strict), Vite 8, React Router 8 (SPA + prerendered public pages), Tailwind CSS 4, Radix primitives, TanStack Query, React Hook Form + Zod, Zustand, Recharts |
| API | Node.js 26 LTS, Express 5, TypeScript (strict), Zod, Prisma 7, Better Auth, Socket.IO, pg-boss, Pino |
| Data | PostgreSQL 17 with row-level security, private S3-compatible storage (Cloudflare R2; SeaweedFS locally), ClamAV |
| Delivery | GitHub Actions, Free plans: Vercel (web, rewrites, mail relay), Neon Functions (API + worker), Neon Postgres, Backblaze B2, Gmail — demo deployed, not yet provisioned (see docs/deployment.md) |

## Repository layout

```
apps/web        React application
apps/api        API, worker, Prisma schema + migrations, CLI tools, tests
packages/shared Schemas, enums, state machines, brand config shared by web and API
packages/config Shared TypeScript configuration
docs/           Architecture, security, operations and status documents
scripts/        Security scans, restore drill, build helpers
infrastructure/ Local Docker init scripts and database role SQL
```

## Quick start

Full instructions, including Windows notes: [`docs/local-development.md`](docs/local-development.md).

```
npm ci
cp .env.example .env && cp apps/api/.env.example apps/api/.env && cp apps/web/.env.example apps/web/.env
npm run services:up
npm run db:deploy -w @devlance/api && npm run db:queue -w @devlance/api && npm run storage:setup -w @devlance/api
npm run db:seed
npm run dev
```

Open http://localhost:5173. Emails sent locally appear at http://localhost:8025.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Web, API and worker with reload |
| `npm run build` | Production build of all packages (web build includes the secret scan) |
| `npm run lint` / `npm run typecheck` / `npm run format:check` | Static checks |
| `npm test` | Unit and integration tests (needs the Docker services) |
| `npm run security:secrets` | Gitleaks scan (history, or working tree before the first commit) |
| `npm run security:bundle-scan` | Scan the built web bundle for secrets |
| `npm run admin:provision -- --email you@example.com` | Make an existing, verified account a super administrator |
| `sh scripts/restore-drill.sh` | Backup and restore drill against the local database |

## Documentation

Start with [`docs/PROJECT_PLAN.md`](docs/PROJECT_PLAN.md), then
[`docs/architecture.md`](docs/architecture.md) and
[`docs/security/access-control-matrix.md`](docs/security/access-control-matrix.md).
