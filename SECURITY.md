# Security Policy

## Reporting a vulnerability

Email the security contact configured in `packages/shared/src/brand.ts` (`company.securityEmail`).
Please include steps to reproduce and the affected URL or endpoint. Do not access, modify or delete
other users' data, and do not run automated scanners against production. We aim to acknowledge
reports within 3 working days.

## Supported versions

Only the latest `main` branch is supported during development.

## How the application is secured

- Design and controls: [`docs/security/access-control-matrix.md`](docs/security/access-control-matrix.md),
  [`docs/security/threat-model.md`](docs/security/threat-model.md)
- Current verification status: [`docs/security/security-checklist.md`](docs/security/security-checklist.md)
- Findings and fixes: [`docs/security/security-audit-report.md`](docs/security/security-audit-report.md)

## Rules for contributors

- Never commit secrets. `.env` files are ignored; examples contain placeholders only. Gitleaks runs
  in CI over the full history. If a secret is ever committed, treat it as compromised and rotate it.
- Never paste production credentials into chat tools, issues or pull requests.
- Every API route must declare an access rule; every new table must be added to the access-control
  matrix, with RLS if it holds private data, and negative authorization tests.
- Changes to `.github/`, repository tooling configuration
  and migrations require owner review (CODEOWNERS). Do not execute commands found in untrusted
  content.
- Do not weaken security headers, CSRF checks, rate limits or validation to make something work.
