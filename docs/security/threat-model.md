# Threat Model

Method: STRIDE per trust boundary, prioritised by likelihood × impact for a marketplace holding personal
data, private project files and private messages. Reviewed at the end of each phase.

## 1. Assets

| Asset | Why it matters |
|---|---|
| Account credentials, sessions, TOTP secrets | Account takeover, admin takeover |
| Private profile data (email, IP, sessions) | Personal data under DPDP Act; harassment risk |
| Proposals and contracts | Commercially sensitive pricing and scope |
| Messages and attachments | Private communications |
| Deliverables and job attachments | Client IP, source code, credentials accidentally included by users |
| Admin capabilities | Suspension, moderation, settings |
| Audit and security logs | Accountability; tampering hides attacks |
| Secrets (DB URLs, auth secret, storage keys, email API key) | Full compromise |
| Backups | Contain everything above |

## 2. Trust boundaries

1. Browser ↔ API (untrusted input, cookies, CSRF, XSS)
2. Browser ↔ object storage (presigned URLs)
3. Browser ↔ Socket.IO (long-lived authenticated channel)
4. API ↔ PostgreSQL (roles, RLS, injection)
5. Worker ↔ uploaded content (malicious files)
6. API/Worker ↔ third parties (Resend, Google OAuth, Sentry)
7. CI/CD ↔ repository and hosting (supply chain, secrets)
8. Developer tooling ↔ repository (tampering with build, CI or tooling configuration)

## 3. Threats and mitigations

| ID | Threat (STRIDE) | Boundary | Mitigation | Verification |
|---|---|---|---|---|
| T1 | IDOR/BOLA: user B reads/modifies user A's proposal, contract, message, file by changing an id (I, T) | 1, 2, 4 | Deny-by-default route descriptors; resource policies in services; RLS on sensitive tables; file downloads resolved through owning resource | Persona matrix tests (anonymous, Client A/B, Freelancer A/B, Admin, Suspended) with swapped ids — CI |
| T2 | Vertical escalation: user becomes admin via sign-up payload, profile update, mass assignment or socket event (E) | 1, 3 | Better Auth `additionalFields` with `input: false`; strict Zod schemas (`.strict()`) reject unknown keys; staff roles only writable with `admins.manage`; super admin only via CLI | Tests posting `role`, `status`, `permissions`, `isSuperAdmin`, `emailVerified` to every write endpoint |
| T3 | Credential stuffing / brute force (S) | 1 | Better Auth rate limits (DB storage), per-IP+email limits, generic error messages, security events + spike alerts, MFA for admins | Rate-limit tests; enumeration tests |
| T4 | Account enumeration via sign-up/reset responses (I) | 1 | `requireEmailVerification: true` (sign-up returns identical response), reset always returns success | Integration tests compare responses for existing/non-existing emails |
| T5 | Session hijacking / fixation (S) | 1 | HttpOnly, Secure, SameSite=Lax cookies; new session token on sign-in; sessions revoked on password reset, suspension, email change; 7-day expiry; admin sessions ≤ 12 h for admin routes | Tests for revocation after reset and suspension |
| T6 | CSRF on cookie-authenticated writes (T) | 1 | SameSite=Lax; Origin allowlist + `Sec-Fetch-Site` check on unsafe methods; JSON-only bodies (forces CORS preflight); Better Auth trustedOrigins | Tests with foreign Origin and `text/plain` bodies |
| T7 | Stored/reflected/DOM XSS via job descriptions, profiles, messages (T, E) | 1 | All user content rendered as text by React; no `dangerouslySetInnerHTML`; markdown not supported in v1; strict CSP (`script-src 'self'`); links rendered only for validated http(s) URLs with `rel="noopener noreferrer nofollow ugc"` | Semgrep rule + XSS payload tests + CSP header test |
| T8 | SQL injection (T, I) | 4 | Prisma parameterised queries; raw SQL only via `Prisma.sql` tagged templates; Semgrep rule forbids `$queryRawUnsafe`/`$executeRawUnsafe` | Semgrep + injection payload tests on search |
| T9 | Malicious upload: malware, polyglot, SVG/HTML XSS, decompression bomb, path traversal (T, E) | 2, 5 | Quarantine prefix; magic-byte detection; purpose-based allowlist (no SVG/HTML/executables); ClamAV with size/recursion limits; random storage keys; `Content-Disposition: attachment`; `nosniff`; downloads blocked until CLEAN | Upload tests with EICAR, renamed executables, SVG, oversize, zip bomb fixture |
| T10 | SSRF via portfolio/website URLs (I) | 1 | The server never fetches user URLs; URLs validated (http/https, length, no credentials) and only rendered as links | Code review + Semgrep |
| T11 | Open redirect via `callbackURL`/`redirectTo` (S) | 1 | Better Auth origin check (trustedOrigins); app-level redirect allowlist of relative paths | Tests with absolute external URLs |
| T12 | Socket abuse: joining others' rooms, spoofing sender, flooding (S, I, D) | 3 | Server-only room joins; sender from session; membership re-check per event; per-socket rate limit; payload validation | Socket integration tests |
| T13 | Race conditions: double award, double review, duplicate proposals (T) | 4 | Row locks + partial unique indexes + unique constraints | Concurrent award test (parallel requests) |
| T14 | Secrets in frontend bundle or git history (I) | 7 | Only `VITE_PUBLIC_*` exposed; bundle scanner; gitleaks pre-commit + CI full history; `.env*` ignored | CI outputs |
| T15 | Dependency compromise / typosquatting (T, E) | 7 | Lockfile + `npm ci`; minimal dependency set reviewed in ADR-011; npm audit; Dependabot; SBOM; GitHub Actions pinned to SHAs; least-privilege `permissions:` | CI |
| T16 | Information disclosure through errors (I) | 1 | Central error handler; stable codes; no stack/SQL/paths in production responses | Tests in production mode |
| T17 | Log injection / sensitive data in logs (I, R) | all | Pino structured JSON; redaction paths; message bodies never logged | Log redaction tests |
| T18 | Repudiation of admin actions (R) | 1 | Append-only audit log (grants) with hash chain; reason required for destructive actions | Audit tests; chain verification script |
| T19 | Admin account takeover (E) | 1 | Mandatory TOTP; re-auth for destructive actions; short admin session window; alerts on admin sign-in from new IP | Tests: admin route without 2FA → 403 |
| T20 | DoS via expensive search or large payloads (D) | 1 | Body limit 100 kB; query length and page limits; statement timeout on app role; rate limits | Load test, limit tests |
| T21 | Backup exposure or loss (I, D) | ops | Encrypted dumps (age public key), private bucket, separate credentials, 30-day lifecycle, restore drills | Restore test log |
| T22 | Tampering with CI or tooling configuration committed to the repository (T) | 8 | CODEOWNERS on `.github/`, migrations and infrastructure; review gate; no auto-execution of commands from repo content | PR review checklist |
| T23 | Spam / fake profiles / fraudulent jobs (S) | 1 | Email verification, eligibility rules, daily limits, duplicate-content heuristics, reports with 48 h SLA, suspension | Tests for limits; moderation E2E |
| T24 | Off-platform payment fraud (S) | business | Clear disclosure on contracts and messages; prohibited-services policy; reporting | Content review |
| T25 | Data retention beyond purpose (DPDP) | ops | Retention jobs; anonymisation on deletion; data export | Retention tests |

## 4. Residual risks (accepted for v1, revisited before launch)

- ClamAV detects known malware only; zero-day documents may pass. Mitigation: attachment-only downloads,
  user warnings on downloads from other users.
- Single-region hosting; RTO depends on provider.
- Email-only identity: fake profiles remain possible; moderation and reporting are the control.
- An independent security review has **not** been performed and is recommended before public launch.
