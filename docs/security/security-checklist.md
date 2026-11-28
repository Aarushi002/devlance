# Security Acceptance Matrix

Last updated: 2026-11-28. Statuses: **PASS** (implemented and verified), **FAIL** (tested and
unsuccessful), **PENDING** (not yet verified), **N/A** (with justification). "Verified" means an
automated test or a recorded check was actually run; the evidence column says which.

## Overall status: **NOT READY FOR PRODUCTION**

Launch gate 5 (managed-database restore) cannot be verified until hosting accounts exist, and the
application has not been deployed to staging. An independent professional security review is
recommended before public launch.

## Launch gates (Octacer page 1)

| # | Gate | Result | Evidence |
|---|---|---|---|
| 1 | An anonymous stranger cannot access private user data | **PASS (local)** | `apps/api/tests/authz.test.ts` › "anonymous stranger" — 14 private endpoints return 401 with no private content; drafts 404 |
| 2 | No secret key in the deployed frontend bundle | **PASS (local build)** / PENDING (deployed) | `scripts/scan-bundle-secrets.mjs` on `apps/web/build` incl. source maps: 13 patterns + the 7 real secret values from `apps/api/.env`, 0 findings; canary test detected. Runs on every build. Re-run against the deployed site at staging. |
| 3 | User B cannot access or modify user A's records | **PASS (local)** | `authz.test.ts` › "user B cannot access…": proposals, jobs, contracts, conversations, messages, notifications, profile sections, portfolio — swapped ids return 404 and DB state is unchanged; RLS fail-closed tests in `security.test.ts` |
| 4 | Public registration cannot create an administrator | **PASS (local)** | `authz.test.ts` › "vertical privilege escalation": role/status/verification fields rejected at sign-up, mass assignment rejected, staff roles only via `admins.manage`/CLI |
| 5 | A database backup has been restored and verified | **PENDING — launch blocker** | Local drill PASSED (`scripts/restore-drill.sh`, evidence `security/evidence/restore-drill-local-2026-11-28.txt`). Owner decision C5: the managed-database restore into staging is still required. |

## The 15 checks

| # | Requirement | Implementation location | Verification method | Test evidence | Result | Outstanding risk | Required remediation |
|---|---|---|---|---|---|---|---|
| 1 | Data ownership & permission matrix | `docs/security/access-control-matrix.md` (tables, REST, files, sockets) | Document review; matrix drives tests | Every table/resource listed | **PASS** | Matrix must be updated for every new table | Enforced by PR checklist |
| 2 | Row-level security | Migration `20261128093000_security_constraints_rls` (14 tables, policies per role), `db/context.ts` (transaction-local context), non-owner `NOBYPASSRLS` roles | Integration tests as the runtime role | `security.test.ts` › RLS: fail-closed without context, no leakage on a pooled single connection, role cannot bypass/alter audit tables; restore drill re-verifies after restore | **PASS** | Public catalogue tables rely on service checks (documented) | — |
| 3 | Anonymous & cross-user testing | `apps/api/tests/authz.test.ts`, `workflow.test.ts`, `security.test.ts` | Automated, real HTTP + real DB, personas: anonymous, Client A/B, Freelancer A/B, admin (with/without MFA), moderator, suspended | 60/60 integration tests pass (2026-11-28) | **PASS** | E2E browser-level negative tests not written yet | Add Playwright suite (KI-008) |
| 4 | Server-side authorization, deny by default | `http/route.ts` (mandatory `access`), `middleware/authenticate.ts`, service policies, state machines | Route-coverage test + persona tests | `security.test.ts` › route coverage: only 12 reviewed routes public; all 28 admin routes `staff` | **PASS** | — | — |
| 5 | No secrets in frontend | `envPrefix: 'VITE_PUBLIC_'`, build-time scan, source maps stripped before deploy | Scan of built bundle incl. maps | 0 findings, canary detected | **PASS (local)** | Deployed bundle not yet scanned | Run scanner against staging URL assets |
| 6 | Git history secret scanning | `.gitleaks.toml`, `scripts/run-gitleaks.mjs`, CI job (full history, all branches) | Gitleaks v8 | Working tree: "no leaks found" (no commits exist yet) | **PASS (working tree)** / PENDING (history, GitHub push protection) | GitHub secret scanning on private repos needs a paid plan | Enable push protection if available; CI gitleaks covers history |
| 7 | Secret management | `config/env.ts` (Zod validation, production placeholder rejection), Pino redaction, `.env.example` placeholders only, per-environment secrets | Startup validation; gitleaks; log redaction config | Invalid env refuses to start; no real secrets in repo | **PASS (local)** / PENDING (provider secret managers) | Rotation procedure documented but not exercised | Configure Render/Cloudflare secrets in Phase 10 |
| 8 | Established authentication | Better Auth 1.7.28 (`auth/auth.ts`): verification required, single-use 1 h reset, sessions revoked on reset, DB sessions, rate limits, enumeration-safe sign-up | Integration tests | `security.test.ts` › enumeration-safe sign-up & reset; reset token single use + revokes sessions; 2FA user gets no session without TOTP; suspended cannot sign in | **PASS** | Email-change flow does not yet revoke other sessions (KI-009); Google OAuth untested (no credentials) | Add session revocation on email change; test OAuth in staging |
| 9 | Admin protection | Permission-based staff roles, mandatory TOTP, 12 h admin session limit, re-auth (10 min) + reason for destructive actions, hash-chained audit log, CLI-only super admin, staff cannot disable 2FA | Integration tests | `authz.test.ts`: non-staff 404, missing permission 403, MFA_REQUIRED, `admins.manage` not grantable, admin cannot read messages/contracts/proposals | **PASS** | — | — |
| 10 | Server-side input validation | Shared strict Zod schemas (`packages/shared`), body limit 100 kB, JSON-only, socket payload schemas, upload metadata + magic bytes | Unit + integration tests | Unknown fields, ranges, ids, URLs, oversize bodies rejected | **PASS** | — | — |
| 11 | Injection & unsafe rendering | Prisma parameterised queries only (lint + Semgrep ban `$queryRawUnsafe`), no `dangerouslySetInnerHTML` (lint + Semgrep), text-only rendering, URL allowlist, redirect allowlist, no server-side URL fetching | Tests, ESLint, Semgrep | SQLi payloads harmless; `<script>` stored/rendered as text (verified in browser); Semgrep 0 blocking findings | **PASS** | — | — |
| 12 | Safe errors | `http/error-handler.ts` (stable codes, request id, no internals) | Integration tests | No stack/SQL/paths in malformed-JSON, 404 and validation responses | **PASS** | — | — |
| 13 | Dependency security | Lockfile + `npm ci`, npm audit, Dependabot (npm, actions, docker), SBOM in CI, reviewed versions (ADR-002/003/011), `effect` override for a ReDoS advisory | npm audit | 0 vulnerabilities (2026-11-28) | **PASS** | ESLint 9 rejected as unsupported → ESLint 10 without jsx-a11y (axe tests to compensate) | Pin GitHub Actions to SHAs before enabling CI |
| 14 | Security logging & alerts | `security_events` + `audit_logs` (append-only grants, hash chain), Pino redaction, `security.alerts` job every 5 min (thresholds in settings) | Integration tests; manual | Events written for sign-in success/failure, CSRF, rate limits, uploads, suspensions, roles | **PASS (logging)** / PENDING (alert delivery) | Alert job not yet exercised end to end; Sentry not configured | Configure Sentry; run alert drill in staging |
| 15 | Backups & verified restore | `scripts/restore-drill.sh`; strategy in `docs/deployment.md` | Actual restore + verification | Local drill PASSED 2026-11-28 | **PENDING — launch blocker** | Managed backups and restore not configured | Phase 10: managed restore into staging |

## Additional controls

| Control | Location | Evidence | Result |
|---|---|---|---|
| Security headers (CSP `default-src 'none'`, nosniff, DENY, no-referrer, Permissions-Policy, HSTS in prod) | `middleware/security.ts`; web `vercel.json` headers | `security.test.ts` › headers | PASS (API) / PENDING (web CSP on deployed site) |
| CSRF (Origin allowlist, Fetch Metadata, JSON-only) | `middleware/security.ts` | foreign origin 403, cross-site 403, text/plain 415 | PASS |
| CORS (single origin, credentials) | `middleware/security.ts` | preflight tests | PASS |
| Rate limiting (shared Postgres store; per user/IP) | `middleware/rate-limit.ts`, Better Auth DB limiter | 7 rapid failed sign-ins → `401 401 401 401 401 429 429` (curl, 2026-11-28); daily proposal limit test (201, 201, 422) | PASS |
| File uploads (allowlist, magic bytes, ClamAV, quarantine, random keys, signed 60 s URLs, attachment disposition, quotas) | `modules/files/*`, `services/clamav.ts` | EICAR rejected, disguised SVG rejected, `.exe` rejected, path traversal neutralised, non-owner 404 | PASS |
| WebSocket authorization | `sockets/index.ts` | anonymous/foreign-origin rejected; typing into others' conversations rejected and not relayed | PASS |
| Concurrency (one contract per job) | partial unique index + row locks | 3 parallel awards → exactly one contract | PASS |
| Money precision | bigint minor units everywhere | unit tests | PASS |
| OWASP ZAP baseline | — | Not run (requires staging URL) | PENDING |
| Accessibility (axe), Lighthouse, load test | — | Not run yet | PENDING |
