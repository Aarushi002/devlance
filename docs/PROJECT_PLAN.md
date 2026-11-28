# Project Plan — DevLance

Status: **Phase 1 complete (owner decisions received 2026-11-28). Phase 2 in progress.**
Current implementation state lives in [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md); decisions
in [`architecture-decisions.md`](architecture-decisions.md); open problems in
[`KNOWN_ISSUES.md`](KNOWN_ISSUES.md).

---

## 1. Product summary

DevLance (provisional name, not trademark-cleared, configurable) is a two-sided marketplace limited to
software work: web, mobile and general software development. Initial market: **India**; architecture is
international (currency codes on every amount, UTC timestamps, country fields, i18n-ready text).

- **Clients** post fixed-price or hourly jobs, invite freelancers, review and shortlist proposals, message,
  award, and run contracts through milestones, deliverables, revisions and completion, then review.
- **Freelancers** maintain a profile and portfolio, search and save jobs, submit proposals, accept
  contracts, deliver work and review.
- **One account, two workspaces.** Users pick a primary role at registration ("Hire talent" / "Find
  freelance work") and can activate the other later. Switching workspace changes the UI only; every
  permission is still decided server-side by capability + resource ownership.
- **Administrators** hold explicit, limited permissions granted by a **super administrator**, who is
  provisioned only through a CLI script run by the owner.

## 2. Owner decisions (2026-11-28)

| Ref | Decision |
|---|---|
| A1 | Name "DevLance", provisional. Brand, logo, domain and company details live in one config module (`packages/shared/src/brand.ts`) plus environment-specific URLs. |
| A2 | Original minimalist wordmark. "Workshop Ledger" direction approved: warm off-white, near-black ink, deep pine-green primary, subtle ochre accent, Source Serif 4 (public headings), IBM Plex Sans (UI), IBM Plex Mono (technical labels). |
| A3 | International-ready; India first. Audience: freelance developers, agencies, consultants, startups, SMBs, companies outsourcing software. |
| A4 | Default currency INR. Money stored as integer minor units (paise) + ISO 4217 code. Ready for USD/GBP/EUR; no conversion in v1. |
| A5 | English only; all UI copy organised in message modules so i18n can be added without rewriting components. |
| A6 | Single account; primary role chosen at sign-up; other role can be activated; switching grants no extra access. |
| A7 | Fixed-price (milestones, deliverables, revisions) and hourly (rate + estimated hours). No time tracking in v1. |
| A8 | Free proposals; configurable daily limit (default 20/day) stored in platform settings; duplicate prevention, rate limits, spam heuristics, suspended-account restrictions. |
| A9 | No manual approval. Freelancer bidding requires verified email, active account and minimum profile (see §6). |
| A10 | No real-money features at all in v1. Clear disclosure that payments are arranged between parties and the platform does not process or protect them. Data model kept extensible for marketplace payments later. |
| A11 | No government ID verification. Email verification required; optional GitHub, LinkedIn, website, portfolio links, certifications. No "verified identity" badge. |
| A12 | Direct invitations: yes. Google OAuth: yes. Better Auth approved after documentation verification (done — see ADR-004). Admin MFA mandatory. |
| B1 | GitHub-ready private repository prepared locally; owner confirms account details when needed. |
| B2 | Vercel Hobby (web; replaced Cloudflare Pages on 2026-11-28 at the owner's request), Render (API + worker), managed PostgreSQL, Cloudflare R2, Resend, Sentry, ClamAV, GitHub Actions. Docker for local dev. No paid service activated without explicit approval. |
| B3 | No domain needed for local development. Domain configuration centralised and per-environment. |
| B4 | Local substitutes: Docker PostgreSQL, Mailpit, MinIO, local worker, local ClamAV, local logging. |
| B5 | Planning load: 1,000–5,000 registered users in 6 months, 50–100 concurrent. Budget target ≤ ₹3,000–5,000/month. Security, backups, file security and monitoring are not to be cut for cost. |
| C1 | India as initial jurisdiction; DPDP Act 2023 and rules considered; no compliance claims without legal review. Company details configurable. |
| C2 | Draft legal set (terms, privacy, cookies, community guidelines, acceptable use, responsibilities, prohibited services, reporting, suspension/termination, data deletion, payment responsibility disclaimer), all marked DRAFT pending owner and legal approval. |
| C3 | Retention defaults (configurable): security logs 1 year, admin audit logs 2 years, account deletion grace 30 days then anonymise/delete, contracts/reviews retained with personal data anonymised, temporary and abandoned uploads auto-cleaned, expired sessions auto-removed. |
| C4 | Owner is first super admin via CLI provisioning. Super admin appoints admins with limited permissions. Report categories: fraudulent jobs, spam proposals, fake profiles, harassment, inappropriate messages, malicious files, impersonation, suspicious activity, prohibited services. Moderation target 24–48 h. |
| C5 | Daily backups, ≥ 30-day retention target, encrypted, restricted, documented restore, object-storage recovery, failure alerts, DR plan. RPO 24 h, RTO 4 h. Local restore test during development; managed restore into isolated staging before launch (local test does not satisfy the launch gate). |
| D1 | Node.js **26 "Lithium" LTS** — verified LTS on this machine (`process.release.lts`), and every selected dependency declares support (ADR-002). Pinned via `.nvmrc`, `engines` and Docker base image. |

## 3. Scope

**In v1:** everything in the brief's sections 4–16 and 18–30, minus the exclusions below.

**Excluded from v1:** payment gateways, escrow, wallets, withdrawals, commissions, subscriptions, paid
credits, financial disputes, identity verification, hourly time tracking, currency conversion,
multiple languages, native mobile apps, AI features. A "Disputed" contract state is not implemented
(no dispute module); problems are raised through reports to moderators.

## 4. Phases

| Phase | Content | State |
|---|---|---|
| 1 | Discovery | Done |
| 2 | Architecture & security planning: architecture, ERD/schema, access-control matrix, threat model, API contracts, auth, file uploads, deployment | In progress |
| 3 | Design system: tokens, wordmark, components, layouts | Pending |
| 4 | Foundation: monorepo, tooling, Docker, env validation, CI | Pending |
| 5 | Authentication & authorization + cross-user test harness | Pending |
| 6 | Marketplace: profiles, portfolio, jobs, search, saved jobs, proposals, contracts, deliverables, reviews | Pending |
| 7 | Messaging, notifications, email, admin, moderation, audit | Pending |
| 8 | Optional modules | Not approved — skipped |
| 9 | Testing & hardening: E2E, scans, a11y, performance, visual regression | Pending |
| 10 | Staging, restore test, monitoring, readiness report; production only after approval | Pending (needs owner accounts) |

Phases 3–7 are built as **vertical slices** (database → API → policy → UI → tests) rather than layer by
layer.

## 5. Status vocabulary

Every feature in `IMPLEMENTATION_STATUS.md` carries exactly one of: **Locally implemented**, **Locally
tested**, **Staging tested**, **Production configured**, **Production verified**, **Pending external
configuration**, **Pending independent security review**.

## 6. Key business rules (summary — full detail in `docs/architecture.md` §5)

- **Freelancer bidding eligibility:** email verified; account ACTIVE; freelancer profile with headline
  (10–120 chars), bio (≥ 150 chars), primary category, ≥ 3 skills, country, availability set; under the
  daily proposal limit.
- **Client posting eligibility:** email verified; account ACTIVE; client profile activated (display name,
  country). All marketplace actions, including saving drafts, require a verified email.
- **One proposal per freelancer per job**, editable only while SUBMITTED.
- **One live contract per job** (database partial unique index + row lock on award).
- **Reviews:** one per party per COMPLETED contract, within 30 days, double-blind (revealed when both
  submit or the window closes), immutable after submission, moderatable.

## 7. Budget position (estimates; verified before any purchase in Phase 10)

The ₹3,000–5,000/month target (≈ US$35–60) is achievable for production if API, worker and ClamAV share
one Render instance with enough RAM for ClamAV signatures (~2 GB), plus a small managed Postgres. A paid,
always-on staging environment may push past the target; options are documented in `docs/deployment.md`
and will be presented for approval before anything is purchased.
