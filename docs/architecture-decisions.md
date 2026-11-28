# Architecture Decision Records

Format: context → decision → alternatives → consequences. Newest last.

## ADR-001 Modular monolith (2026-11-28, accepted)
**Context:** small team, 50–100 concurrent users, strong relational invariants.
**Decision:** one codebase, processes web / API / worker, modules with routes→controller→service→policy
layers; no cross-module DB access except through services.
**Alternatives:** microservices (operational cost, distributed transactions), serverless functions
(poor fit for WebSockets and long jobs).
**Consequences:** simple deploys and transactions; modules can be extracted later.

## ADR-002 Node.js 26 LTS (2026-11-28, accepted)
**Context:** owner asked for a supported LTS compatible with all dependencies, not simply the newest.
**Evidence:** `process.release.lts === "Lithium"` on the dev machine (v26.13.1); declared `engines` of the
chosen packages all include Node 26 (Prisma CLI `^22.18 || ^24.11 || >=26`, Vitest `^22.12 || ^24 || >=26`,
Sentry `>=23.2`, React Router `>=22.22`, pg-boss `>=22.12`, Vite `>=22.12`, ESLint `>=24`).
**Decision:** pin Node 26 via `.nvmrc`, `engines: ">=26.0.0 <27"` and `node:26-*` Docker images.
**Alternatives:** Node 24 (maintenance LTS) — would require installing a second runtime locally with no
compatibility benefit.
**Consequences:** hosting must offer Node 26; using Docker images on Render removes that dependency.

## ADR-003 PostgreSQL + Prisma 7 (2026-11-28, accepted)
**Decision:** PostgreSQL 17; Prisma **7.10.x** with `@prisma/adapter-pg`.
**Why not Prisma 8:** the npm `latest` tag is `8.0.0-rc.36` (a release candidate) and Better Auth's Prisma
adapter peer range is `^5 || ^6 || ^7`. Production code does not ship on release candidates.
**Alternatives:** MySQL (no RLS, weaker FTS), MongoDB (poor fit for relational invariants), Drizzle
(mandated stack names Prisma).

## ADR-004 Better Auth for authentication (2026-11-28, accepted)
**Verification performed:** official docs read 2026-11-28 (Express integration, Prisma adapter, sessions,
cookies, rate limit, 2FA, email/password, Google, security reference, database hooks, options); npm
metadata checked (`better-auth@1.7.28`, depends on audited `@noble/hashes`, `jose`).
**Decision:** Better Auth in Express (`toNodeHandler` at `/api/auth/*splat`, before `express.json()`),
DB sessions, `twoFactor` plugin, Google provider, DB-backed rate limiting, `telemetry.enabled=false`.
We do **not** use the Better Auth admin plugin: staff roles/permissions are our own tables so that no
`role` column exists on `users` that a misconfigured endpoint could set; suspension is our own `status`
field enforced in a `hooks.before` sign-in check plus session deletion.
**Alternatives:** Supabase Auth (refresh token in localStorage for SPAs, second vendor), Clerk (per-MAU
cost, cross-domain cookies), Auth0 (cost).
**Consequences:** we operate the auth tables; version upgrades must be reviewed against the changelog.

## ADR-005 Sessions in HttpOnly cookies on sibling subdomains (accepted)
Web `www.` and API `api.` on one registrable domain → first-party `SameSite=Lax` cookies, no tokens in
JavaScript. Locally, Vite proxies `/api` and `/socket.io` to the API so the browser sees one origin.

## ADR-006 CSRF defence (accepted)
SameSite=Lax + Origin allowlist + `Sec-Fetch-Site` check on unsafe methods + JSON-only bodies. No
synchronizer token: with JSON-only bodies a cross-site request cannot be sent without a CORS preflight,
which the allowlist rejects. Better Auth applies its own origin check for `/api/auth`.

## ADR-007 Row-level security as defence in depth (accepted)
See `security/access-control-matrix.md` §4. Transaction-local `set_config` context; non-owner
`NOBYPASSRLS` runtime role; forced RLS; separate worker role.

## ADR-008 pg-boss instead of Redis-based queues (accepted)
Durable jobs in Postgres; enqueue in the same transaction as the business write. Redis is introduced only
when horizontal scaling requires it (Socket.IO adapter can also use Postgres).

## ADR-009 Direct-to-storage uploads with quarantine and ClamAV (accepted)
Presigned PUT to `quarantine/`, worker verification and scan, promotion to `files/`. The API never
buffers file bodies. See `architecture.md` §3.6.

## ADR-010 SPA with prerendered public pages (accepted, to revisit in Phase 9)
Static marketing/legal pages prerendered at build; job/profile metadata set client-side, sitemap from
API. Phase 9 evaluates a Cloudflare Pages Function to inject job/profile meta for crawlers. Full SSR was
rejected for v1: the frontend host is static and the API is separate; SSR would add a third runtime.

## ADR-011 TypeScript 6.0 rather than 7.0 (2026-11-28, accepted)
TypeScript 7.0.2 is `latest`, but `typescript-eslint@8.74` declares `typescript >=4.8.4 <6.1.0`. Type-aware
linting is a security control (e.g. `no-floating-promises`, `no-unsafe-*`), so we pin TypeScript 6.0.x
until typescript-eslint supports 7.

## ADR-012 Password hashing: Better Auth default scrypt (accepted)
scrypt is memory-hard and accepted by OWASP. Switching to Argon2id would add a native dependency
(`@node-rs/argon2`) for marginal benefit; revisit if a security review requires it.

## ADR-013 Dependency policy (accepted)
Each runtime dependency must have a stated purpose, active maintenance and no overlapping library. The
dependency list with justifications is kept in `docs/dependencies.md` and reviewed on every addition.
