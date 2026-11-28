# Security Audit Report (internal, development phase)

Prepared during development on 2026-11-28 by the implementing engineer. This is **not**
an independent assessment. Findings below were found by the automated test suites, scanners and
manual browser testing, and are recorded with what was actually run.

## Tools run

| Tool | Scope | Result |
|---|---|---|
| Vitest integration suites (authz, workflow, security) | API against real Postgres with production migrations, RLS, role grants, ClamAV, S3 | 60/60 pass |
| Vitest unit (shared) | money, state machines, eligibility, schemas | 11/11 pass |
| ESLint 10 + typescript-eslint (incl. security syntax bans) | whole repo | 0 errors, 0 warnings |
| TypeScript (strict) | all workspaces | 0 errors |
| npm audit | all dependencies | 0 vulnerabilities |
| Gitleaks v8 | working tree (no commits yet) | no leaks found |
| Semgrep (p/typescript, p/nodejsscan, p/secrets, project rules) | source | 9 findings → 0 blocking after triage (below) |
| Frontend bundle scanner | production build incl. source maps | 0 findings; canary detected |
| Restore drill | local Postgres | passed |
| Manual browser testing | sign-in, dashboard, contract, messaging (XSS payload), mobile 375 px | as described below |
| OWASP ZAP, axe, Lighthouse, k6 | — | **not run yet** |

## Findings

### F-01 Notification creation failed under row-level security — Medium (functional/security design) — Fixed
- **Component:** `services/notifications.ts`, notifications RLS policy.
- **Evidence:** workflow tests returned 500; server log `new row violates row-level security policy for table "notifications"`.
- **Cause:** PostgreSQL applies the SELECT policy to `INSERT … RETURNING` and to `INSERT … ON CONFLICT`; the sender correctly cannot read the recipient's notification.
- **Impact:** proposals, awards and messages could not be created (fail-closed; no data exposure).
- **Remediation:** narrow `SECURITY DEFINER` function `create_notification()` requiring a user context; direct app inserts removed (migration `20261128140000`).
- **Retest:** workflow suite 10/10 pass.

### F-02 Double-blind review reveal could never trigger — Medium (business logic) — Fixed
- **Component:** `contracts.service.ts › submitReview`.
- **Evidence:** RLS hides the counterparty's unpublished review, so the "both submitted" check always saw none.
- **Remediation:** participant-checked `publish_contract_reviews_if_complete()` (migration `20261128120000`).
- **Retest:** workflow test verifies hidden-until-both, then visible on the public profile.

### F-03 Public profile crashed when reading review contract titles — Low — Fixed
- **Cause:** a required Prisma relation (`review.contract`) is null for viewers who cannot see the contract under RLS.
- **Remediation:** `reviews.project_title` snapshot (migration `20261128150000`). Lesson recorded: never traverse into RLS-protected relations from public reads.

### F-04 Session token returned in JSON body after sign-in — Low (hardening) — Fixed
- **Evidence:** `{"token":"…"}` in the sign-in response while the HttpOnly cookie was also set.
- **Impact:** an XSS could read the token (an XSS could already act as the user, so impact is limited).
- **Remediation:** `hooks.after` replaces `token` with `null` on sign-in, sign-up, verification and 2FA responses. **Retest:** manual curl shows `"token":null` with the cookie still issued; `security.test.ts` asserts `token === null`.

### F-05 Presigned uploads rejected by storage (BadDigest) — Functional — Fixed
- **Cause:** AWS SDK default request checksums in presigned URLs (also breaks Cloudflare R2).
- **Remediation:** `requestChecksumCalculation/responseChecksumValidation: 'WHEN_REQUIRED'`.

### F-06 Semgrep: hard-coded secrets (2) — False positive — Accepted
- `prisma/seed.ts` local-only seed password (seed refuses non-local databases) and `vitest.config.ts` test-only placeholders. Annotated inline with justification.

### F-07 Semgrep: regex DoS warnings (4) — False positive — Accepted
- `config/env.ts`, `db/context.ts`, `request-context.ts`, `money.ts`: all anchored patterns with bounded, non-nested quantifiers on bounded input.

### F-08 Frontend scanner flagged `BETTER_AUTH_SECRET` — False positive — Scanner improved
- Library code contains the variable *name*; no value is present (`envPrefix` exposes only `VITE_PUBLIC_*`). The scanner now matches assignments and, more strongly, the literal secret values from local env files.

### F-09 Development Docker Desktop instability (stale AF_UNIX sockets on this Windows preview build) — Environment — Workaround documented
- Not an application issue. Recovery steps in `docs/troubleshooting.md`.

## Open items (not findings, not yet verified)

See `security-checklist.md` PENDING rows: managed restore, deployed bundle scan, ZAP baseline,
alert delivery, Sentry, email-change session revocation (KI-009), Google OAuth, E2E/axe/Lighthouse/load tests.
