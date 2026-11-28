# Known Issues and Open Items

| ID | Item | Severity | Status |
|---|---|---|---|
| KI-001 | Launch gate 5 (verified managed-database restore) requires hosting accounts | Launch blocker | Pending external configuration (local drill passed) |
| KI-002 | Legal documents are drafts requiring owner and legal review | Launch blocker | Pending |
| KI-003 | "DevLance" is not trademark-cleared | Business | Owner to check |
| KI-004 | Hosting prices in `deployment.md` are unverified estimates | Planning | Verify before purchase |
| KI-005 | No independent professional security review yet | Launch recommendation | Pending |
| KI-006 | GitHub secret scanning/push protection for private repos needs a paid GitHub plan; Gitleaks in CI is the substitute | Low | Accepted |
| KI-007 | `eslint-plugin-jsx-a11y` does not support ESLint 10 and ESLint 9 is unsupported; static a11y lint is absent | Low | Compensate with axe in Playwright (KI-008) |
| KI-008 | Playwright E2E, axe accessibility and visual-regression suites not written | Medium | Not started |
| KI-009 | Confirming an email change does not revoke the user's other sessions (docs/authentication.md describes the target behaviour) | Medium | Open |
| KI-010 | Retention, review-publish, job-expiry and alert jobs are scheduled but not exercised by automated tests | Medium | Open |
| KI-011 | OpenAPI document is not generated yet; `api-reference.md` + access-control matrix are the current contract | Low | Open |
| KI-012 | Account-deletion cancellation is via support only (users in the 30-day grace period cannot sign in) | Low | Accepted for v1 |
| KI-013 | Authenticator setup shows a setup key and `otpauth://` link but no QR code (avoids an extra dependency) | Low | Accepted |
| KI-014 | Job/profile detail pages are client-rendered; social previews for them need the planned Pages Function | Low | ADR-010 |
| KI-015 | Docker Desktop on this Windows preview build leaves stale sockets that stop it starting; see troubleshooting | Dev environment | Workaround documented |
| KI-016 | Admin UI not browser-verified end to end (needs a TOTP-enabled admin session) | Low | Open |
| KI-017 | Third-party GitHub Actions use version tags, not pinned SHAs | Medium (supply chain) | Pin before enabling CI |
| KI-018 | Not yet confirmed on Neon that roles created by SQL stay `NOBYPASSRLS` (Neon's console-created roles inherit `BYPASSRLS`); the RLS model depends on it | High (blocks hosting) | `neon-setup.sql` ends with a check; verify when the database exists |
| KI-019 | `MIGRATION_DATABASE_URL` sits on the Render API service so the container can migrate at start; a compromised API process could read it | Medium | Accepted for the demo; move migrations to a separate job before production |
| KI-020 | Nightly encrypted `pg_dump` to R2 not implemented; Render Hobby keeps only 3 days of point-in-time recovery | High (30-day retention target) | Open |
| KI-021 | Hosted API is also reachable directly at its onrender.com address; with `TRUST_PROXY_HOPS=2` a direct caller can spoof `X-Forwarded-For` and spread requests across fake IPs to dodge per-IP rate limits (per-account limits still apply) | Medium | Accepted for the demo; a custom domain or a shared-secret check removes it |
| KI-022 | Free hosting: email goes API → signed Vercel relay → Gmail SMTP (≈ 500/day); real-time uses long-polling through Vercel rewrites; the API sleeps after 15 idle minutes. None verified on the hosted setup yet | Medium | Verify after the first deploy |
| KI-023 | Free hosting has no malware scanning (`FILE_SCANNING=disabled`): uploads are limited to magic-byte-verified PNG/JPEG/WebP images; documents and archives are refused | High (feature reduced) | Accepted for the free demo; paid hosting restores ClamAV |
