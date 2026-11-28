# Access-Control Matrix (Octacer check 1)

This document is the **specification** that authorization code and tests are written against. A resource
is not implemented until its row here exists. Tests in `apps/api/tests/authz/` are driven from the same
persona × resource × action expectations.

## 1. Actors

| Actor | Definition |
|---|---|
| Anonymous | No valid session |
| Authenticated | Valid session, account `ACTIVE`, email verified (unverified users can only reach account/verification endpoints) |
| Client | Authenticated + `client_profiles` row |
| Freelancer | Authenticated + `freelancer_profiles` row |
| Owner | The user who owns the specific row (e.g. `jobs.clientId`) |
| Participant | A party to the specific contract or conversation |
| Staff(p) | Authenticated + MFA enabled + holds staff permission `p` |
| Suspended | Account `SUSPENDED`: sessions revoked, sign-in blocked, all API calls → 403 `ACCOUNT_SUSPENDED` |
| System | Worker process (`devlance_worker` DB role) |

Staff permission codes: `users.read`, `users.suspend`, `jobs.moderate`, `reviews.moderate`,
`reports.read`, `reports.manage`, `taxonomy.manage`, `audit.read`, `security.read`, `settings.manage`,
`metrics.read`, `admins.manage` (super administrator only). Staff permissions never grant access to
private messages, private files, proposals or contracts; moderators see only the evidence snapshot
captured in a report.

## 2. Table matrix

R = read, C = create, U = update, D = delete. "—" = never through the API.

| Table | Data owner | Public R | Authenticated R | C | U | D | Staff | Sensitive fields (never in public DTOs) |
|---|---|---|---|---|---|---|---|---|
| users | user | display name + avatar only via profiles | self (full own account) | sign-up only | self: name; email via verified change flow | self: deletion request (30-day grace) | `users.read` (email, status, dates), `users.suspend` | email, status, ip, 2FA state, deletion dates |
| sessions | user | — | self: list own | Better Auth | Better Auth | self (revoke own); system on suspension/reset | `users.suspend` revokes all | token, ip, user agent |
| accounts / verifications / two_factors | user | — | — | Better Auth | Better Auth | Better Auth | — | password hash, TOTP secret, tokens |
| staff_roles / permissions / user_staff_roles | platform | — | self: own permissions list | `admins.manage` | `admins.manage` | `admins.manage` (not system roles; not last super admin) | — | — |
| freelancer_profiles (+ skills, experience, education, certifications) | freelancer | if visibility PUBLIC | if visibility PUBLIC or LOGGED_IN; owner always | self (activate capability) | owner | owner (deactivate) | `users.read` view; `users.suspend` hides via suspension | private contact info is not stored on profiles |
| client_profiles | client | display name, company, country, member-since, job stats | same | self | owner | owner | `users.read` | — |
| categories, skills | platform | active ones | active ones | `taxonomy.manage` | `taxonomy.manage` | deactivate only (`taxonomy.manage`) | — | — |
| portfolio_projects (+ attachments) | freelancer | if profile visible | if profile visible | owner (freelancer) | owner | owner | via report snapshot only | — |
| jobs | client | PUBLISHED/AWARDED/IN_PROGRESS/COMPLETED/CLOSED + PUBLIC + moderation ACTIVE (summary only; client shown by display name) | same; owner sees own drafts; invited freelancers see INVITE_ONLY | client (verified to publish) | owner, only via allowed transitions & editable fields while DRAFT/PUBLISHED/PAUSED | owner: DRAFT only (others cancel) | `jobs.moderate`: set moderationState | client email, internal moderation notes |
| job_invitations | client→freelancer | — | client owner of job; invited freelancer | job owner (target must be freelancer, not self, not blocked) | invited freelancer (accept/decline); owner (cancel) | — | — | — |
| saved_jobs | freelancer | — | owner | owner | — | owner | — | — |
| proposals (+ milestones, attachments) | freelancer | — | proposal owner; owner of the job | eligible freelancer (rules in architecture §5.2) | owner (SUBMITTED only, editable fields); job owner (status transitions only) | — (withdraw instead) | via report snapshot only | all fields private |
| contracts (+ milestones, deliverables, events) | both parties | — | participants | job owner via award | participants via state machine only | — | via report snapshot only | all fields private |
| reviews | reviewer | published + moderation ACTIVE | same; reviewer sees own unpublished | participant of COMPLETED contract within window, once | — (immutable) | — | `reviews.moderate`: hide/restore | reviewer identity of unpublished review |
| conversations / participants | participants | — | participants | user with an engagement (proposal, invitation or contract) with the other party, and no block either way | participant: archive, read marker | — | — | all |
| messages (+ attachments) | sender | — | participants | participant, not blocked, rate-limited | sender: edit within 15 min | sender: soft delete | — (report snapshot only) | body |
| user_blocks | blocker | — | blocker | self | — | blocker | — | — |
| notifications / preferences | recipient | — | recipient | system | recipient: mark read; preferences | recipient | — | — |
| files | uploader | via owning public resource (avatar, portfolio of visible profile) | via owning resource policy (see §5) | authenticated, quota-limited | — | uploader (detach + delete) | — | storage key, sha256 |
| reports | reporter | — | reporter (own, status only) | authenticated | — | — | `reports.read`, `reports.manage` | reporter identity hidden from target |
| audit_logs | platform | — | — | system/service on admin writes | — (DB grant prevents) | retention job only | `audit.read` | redacted before/after |
| security_events | platform | — | self: own sign-in history | system | — (DB grant prevents) | retention job only | `security.read` | ip, user agent |
| platform_settings | platform | public subset (e.g. limits shown in UI) | same | — | `settings.manage` (audited) | — | — | — |

## 3. REST endpoint matrix

Every route declares its access descriptor in code; this table mirrors them. Resource policy = check
performed in the service after loading the resource. Rate-limit buckets are defined in
`apps/api/src/config/rate-limits.ts`.

| Method & path | Access | Resource policy | Rate limit |
|---|---|---|---|
| `POST /api/auth/*` (Better Auth: sign-up, sign-in, verify, reset, 2FA, sessions) | public / session | Better Auth + hooks (status check, role fields not accepted) | auth bucket: sign-in 5/min/IP+email, sign-up 5/h/IP, reset 3/h/email, 2FA 3/10s |
| `GET /api/v1/health`, `/health/ready` | public | — | global |
| `GET /api/v1/me` | authenticated (unverified allowed) | self | default |
| `PATCH /api/v1/me` | authenticated | self; allowlisted fields only | default |
| `POST /api/v1/me/capabilities/{client,freelancer}` | authenticated | self | default |
| `PUT /api/v1/me/workspace` | authenticated | self; must hold capability | default |
| `DELETE /api/v1/me` | authenticated + fresh session | self | sensitive 3/h |
| `GET /api/v1/me/export` | authenticated + fresh session | self | 1/day |
| `GET /api/v1/categories`, `/skills` | public | active only | search bucket |
| `GET /api/v1/freelancers`, `/freelancers/:id` | public | visibility rules | search bucket |
| `PUT /api/v1/me/freelancer-profile` (+ skills, experience, education, certifications) | freelancer | owner | write bucket |
| `PUT /api/v1/me/client-profile` | client | owner | write bucket |
| `GET/POST/PATCH/DELETE /api/v1/me/portfolio[/:id]`, `PUT /api/v1/me/portfolio/order` | freelancer | owner; reorder accepts only own ids | write bucket |
| `GET /api/v1/jobs`, `GET /api/v1/jobs/:id` | public | public visibility rules; owner/invitee extras when authenticated | search bucket 60/min/IP |
| `POST /api/v1/jobs` | client | — | job create 10/day/user |
| `PATCH /api/v1/jobs/:id` | client | owner; editable states only; allowlisted fields | write bucket |
| `POST /api/v1/jobs/:id/status/{publish,pause,resume,close,cancel}` | client | owner; state machine | write bucket |
| `DELETE /api/v1/jobs/:id` | client | owner; DRAFT only | write bucket |
| `GET /api/v1/me/jobs` | client | owner | default |
| `POST /api/v1/jobs/:id/invitations` | client | owner; target freelancer, not blocked | 30/day |
| `GET /api/v1/me/invitations`, `POST /api/v1/invitations/:id/{accept,decline}` | freelancer | invitee | write bucket |
| `GET/PUT/DELETE /api/v1/me/saved-jobs[/:jobId]` | freelancer | owner; job must be publicly visible to save | write bucket |
| `POST /api/v1/jobs/:id/proposals` | freelancer | eligibility, not own job, PUBLISHED, deadline, daily limit (setting), unique | proposal 20/day (setting) + 5/min |
| `GET /api/v1/jobs/:id/proposals` | client | job owner | default |
| `GET /api/v1/proposals/:id` | authenticated | proposal owner or job owner (job owner view moves SUBMITTED → UNDER_REVIEW) | default |
| `PATCH /api/v1/proposals/:id` | freelancer | owner; SUBMITTED only | write bucket |
| `POST /api/v1/proposals/:id/withdraw` | freelancer | owner; state machine | write bucket |
| `POST /api/v1/proposals/:id/{shortlist,reject}` | client | job owner; state machine | write bucket |
| `POST /api/v1/proposals/:id/award` | client | job owner; award transaction | 10/h |
| `GET /api/v1/me/proposals` | freelancer | owner | default |
| `GET /api/v1/contracts`, `/contracts/:id` (+ `/events`) | authenticated | participant | default |
| `POST /api/v1/contracts/:id/{accept,decline}` | freelancer | contract freelancer; PENDING_ACCEPTANCE | write bucket |
| `POST /api/v1/contracts/:id/withdraw-offer` | client | contract client; PENDING_ACCEPTANCE | write bucket |
| `POST/PATCH /api/v1/contracts/:id/milestones[/:mid]` | client | contract client; not terminal | write bucket |
| `POST /api/v1/contracts/:id/deliverables` | freelancer | contract freelancer; ACTIVE/REVISION_REQUESTED | upload bucket |
| `POST /api/v1/deliverables/:id/{approve,request-revision}` | client | contract client; deliverable SUBMITTED | write bucket |
| `POST /api/v1/contracts/:id/{complete,cancel}` | participant | complete: client; cancel: either; state machine | write bucket |
| `POST /api/v1/contracts/:id/reviews` | participant | COMPLETED, within 30 days, once | 5/day |
| `GET /api/v1/users/:id/reviews` | public | published + ACTIVE only | search bucket |
| `GET/POST /api/v1/conversations`, `GET /api/v1/conversations/:id/messages` | authenticated | participant; create requires engagement + no block | default |
| `POST /api/v1/conversations/:id/messages` | authenticated | participant, not blocked | message 30/min/user, 500/day |
| `PATCH/DELETE /api/v1/messages/:id` | authenticated | sender; edit ≤ 15 min | write bucket |
| `POST/DELETE /api/v1/blocks/:userId` | authenticated | self; not self | write bucket |
| `GET /api/v1/notifications`, `POST /api/v1/notifications/{:id/read,read-all}`, `GET/PUT /api/v1/me/notification-preferences` | authenticated | recipient | default |
| `POST /api/v1/uploads`, `POST /api/v1/uploads/:id/complete` | authenticated | uploader; purpose allowlist; quota | upload 30/h/user |
| `GET /api/v1/files/:id/download` | public or authenticated | resource policy §5; CLEAN only | download 120/h/user |
| `POST /api/v1/reports` | authenticated | reporter must be able to see the target; snapshot captured server-side from what the reporter can read | 10/day |
| `POST /api/v1/contact` | public | — | 3/h/IP |
| `GET /api/v1/sitemap.xml` | public | public resources only | global |
| `/api/v1/admin/*` | Staff(p) — every admin route requires MFA enabled, a session ≤ 12 h old, and its permission; destructive actions require re-auth within 10 min and a reason | per-route permission (see `docs/admin-manual.md`) | admin bucket 120/min/user |

## 4. Row-level security (Octacer check 2)

The browser has **no** direct database access (no PostgREST/Supabase API, no credentials in the bundle).
RLS is applied as defence in depth to the tables whose leakage would be most harmful:

| Table | RLS | Policy for `devlance_app` (requires `app.user_id`) | Policy for `devlance_worker` |
|---|---|---|---|
| conversations | ✅ | participant (`user_low_id` or `user_high_id` = ctx) | read for notification fan-out |
| conversation_participants | ✅ | own rows, or rows of conversations you participate in | read |
| messages | ✅ | conversation participant | read/update for anonymisation |
| message_attachments | ✅ | via message's conversation | read |
| proposals | ✅ | freelancer_id = ctx OR job.client_id = ctx; insert only with freelancer_id = ctx | read/update for system rejections |
| contracts | ✅ | client_id = ctx OR freelancer_id = ctx | read |
| milestones, deliverables, contract_events | ✅ | via contract participants | read |
| notifications | ✅ | read/update/delete: user_id = ctx; inserts only via `create_notification()` (requires a context) | insert/read/delete |
| reviews (unpublished) | ✅ | published rows public; unpublished only to reviewer/participants | publish/update |

Not under RLS, with reasoning:

- **Better Auth tables** (`users`, `sessions`, `accounts`, `verifications`, `two_factors`, `rate_limits`):
  the auth framework queries them before a user context exists; protected by API-level controls and by
  never exposing those columns in DTOs.
- **Public catalogue tables** (`jobs`, profiles, `categories`, `skills`, portfolio): mostly public;
  visibility rules are enforced in services and covered by tests. RLS here would require a public
  context that adds little.
- **`files`**: access depends on the owning resource, which is already protected; the files service
  resolves the owning resource under user context.
- **`audit_logs`, `security_events`**: protected by **grants** (app role INSERT/SELECT; only
  permission-checked admin routes read them).

Context leakage controls:

1. `set_config('app.user_id', $1, true)` is transaction-local; pooled connections are clean after
   commit/rollback.
2. Queries on RLS tables outside `withUserContext` return no rows (fail-closed) — covered by an
   integration test that runs a raw query on a pooled connection after a context transaction.
3. `devlance_app` and `devlance_worker` are `NOBYPASSRLS` and do not own any table, so RLS always applies
   to them. RLS is not FORCEd: the owner (`devlance_migrator`) is used only for migrations, the
   development seed and the super-admin CLI — never by the running application.
4. The worker uses its own role whose policies are explicit and narrow.
5. Narrow SECURITY DEFINER functions handle the few cross-user system actions (rejecting other
   proposals on acceptance, revealing double-blind reviews, creating a counterparty notification,
   public profile counts). Each checks the caller context and returns no private rows.
6. Admin aggregate metrics use `SECURITY DEFINER` functions that return counts only, owned by the
   migrator role, with `search_path` pinned.

## 5. File access matrix

| Purpose | Upload | Download |
|---|---|---|
| AVATAR | self | anyone who can see the profile |
| PORTFOLIO | freelancer owner | anyone who can see the profile |
| JOB_ATTACHMENT | job owner | job owner; freelancers who can see the job **and** are signed in |
| PROPOSAL_ATTACHMENT | proposal owner | proposal owner; job owner |
| DELIVERABLE | contract freelancer | contract participants |
| MESSAGE_ATTACHMENT | conversation participant | conversation participants |

All downloads require status `CLEAN`; links are presigned for 60 s with
`Content-Disposition: attachment` (images used inline are restricted to PNG/JPEG/WebP). Buckets are
private; there are no public object URLs.

## 6. WebSocket event matrix

| Event (direction) | Who | Server checks |
|---|---|---|
| `connection` | authenticated | session cookie valid, account ACTIVE, Origin allowlisted; server joins `user:{id}` only |
| `conversation:typing` (c→s) | participant | Zod payload, membership, not blocked, 1 per 2 s per conversation |
| `conversation:read` (c→s) | participant | Zod payload, membership, message belongs to conversation |
| `message:new`, `message:updated` (s→c) | participants | emitted only to participants' user rooms after DB commit |
| `notification:new`, `notification:count` (s→c) | recipient | emitted to recipient's user room |
| `presence` | — | not implemented (privacy) |
| any other event | — | rejected and logged as security event |

Socket events are rate-limited (20 events/10 s per socket; disconnect after repeated violations).
Sessions are re-validated at most every 30 s per socket and on every event; suspension disconnects
immediately.
