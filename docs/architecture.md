# Architecture

DevLance is a **modular monolith**: one TypeScript codebase with three deployable processes (web, API,
worker) that share one PostgreSQL database. Modules have explicit boundaries so that any of them
(messaging, files, notifications) can later be extracted.

## 1. System overview

```mermaid
flowchart LR
  subgraph Client
    B[Browser — React SPA<br/>apps/web]
  end
  subgraph Edge
    CF[Vercel<br/>static assets + prerendered public pages]
  end
  subgraph Render
    API[API process — apps/api<br/>Express 5: /api/auth (Better Auth), /api/v1 REST,<br/>Socket.IO /socket.io]
    W[Worker process — apps/api worker entry<br/>pg-boss: email, file scan, retention, backups]
    AV[clamd]
  end
  PG[(PostgreSQL<br/>app data · sessions · rate limits · job queue)]
  S3[(Private object storage<br/>R2 in prod / MinIO locally)]
  MAIL[Resend in prod / Mailpit locally]
  SEN[Sentry]

  B -- HTML/JS --> CF
  B -- HTTPS JSON + HttpOnly cookie --> API
  B -- WSS + same cookie --> API
  B -- presigned PUT / GET --> S3
  API --> PG
  W --> PG
  W --> S3
  W --> AV
  W --> MAIL
  API --> SEN
  W --> SEN
```

Local development replaces every external service with a Docker container (Postgres, MinIO, Mailpit,
ClamAV). Nothing in local development requires an external account.

## 2. Repository layout

```
devlance/
├── apps/
│   ├── web/            React 19 + Vite + React Router + Tailwind 4 SPA
│   └── api/            Express 5 API, Socket.IO, worker entry, Prisma schema & migrations
├── packages/
│   ├── shared/         Zod schemas, DTO types, enums, state machines, brand config, money utils
│   └── config/         Shared tsconfig / eslint / prettier presets
├── docs/               All documentation (this file and siblings)
├── scripts/            Repo scripts: secret scan of bundles, backup/restore helpers
├── infrastructure/     docker (init SQL, clamd), Render worker entrypoint (render.yaml, vercel.json and Dockerfile are at the root)
└── .github/workflows/  CI, security scanning, deploy (staging/prod gated)
```

`packages/shared` is the single source of truth for request schemas and state machines: the API
validates with exactly the schemas the web forms use, so client validation can never be looser than the
server's (the server remains authoritative).

## 3. API internals

### 3.1 Module structure

Each module in `apps/api/src/modules/<name>/` contains:

| File | Responsibility |
|---|---|
| `*.routes.ts` | Express router: binds method + path to middleware chain and controller. No DB access. |
| `*.controller.ts` | Parses validated input, calls service, maps result to DTO. No DB access. |
| `*.service.ts` | Business logic and transactions. The only layer that touches Prisma. |
| `*.policy.ts` | Pure authorization functions `(actor, resource, action) → allow/deny`. |
| `*.dto.ts` | Explicit response shapes (field allowlist). Database rows are never returned directly. |

Modules: `auth` (Better Auth integration, session helpers), `users`, `profiles`, `taxonomy` (categories,
skills), `portfolio`, `jobs`, `search`, `saved-jobs`, `invitations`, `proposals`, `contracts`
(milestones, deliverables), `conversations` (messages), `notifications`, `reviews`, `files`, `reports`,
`admin`, `settings`, `health`.

### 3.2 Request pipeline (every protected request)

```mermaid
flowchart LR
  R[Request] --> RID[correlation id] --> SEC[helmet / CORS allowlist / body limit] --> CSRF[origin + fetch-metadata check<br/>on unsafe methods]
  CSRF --> RL[rate limiter<br/>per IP + per user]
  RL --> AUTHN[authenticate:<br/>Better Auth getSession]
  AUTHN --> STATUS[account status:<br/>ACTIVE only]
  STATUS --> VAL[Zod strict validation<br/>params · query · body]
  VAL --> PERM[capability / permission check]
  PERM --> SVC[service: load resource →<br/>resource policy → state machine →<br/>transaction]
  SVC --> DTO[DTO mapping] --> RES[Response]
```

Deny-by-default is enforced structurally: routes are declared through a `defineRoute()` helper that
requires an `access` descriptor (`public`, `authenticated`, `capability:freelancer`,
`permission:<code>`). A unit test enumerates the Express router stack and fails if any route lacks one.

### 3.3 Database access and row-level security

- The API connects as `devlance_app`: not the table owner, `NOBYPASSRLS`, only `SELECT/INSERT/UPDATE/
  DELETE` on application tables, and only `INSERT/SELECT` on `audit_logs` and `security_events`.
- Migrations run as `devlance_migrator` (owner). The worker connects as `devlance_worker` with explicit
  RLS policies for the tables it must process.
- Sensitive tables have RLS enabled (not forced: only the migrator role owns tables, and it is
  never used by the running application). Their policies read
  `current_setting('app.user_id', true)`; if it is not set, the policies match no rows (fail closed).
- Services touching those tables run inside `withUserContext(userId, fn)`, which opens an interactive
  Prisma transaction and executes `SELECT set_config('app.user_id', $1, true)`. The third argument makes
  the setting **transaction-local**, so a pooled connection returned to the pool carries no context.
- RLS is defence in depth: services still apply explicit policy checks and `where` filters; RLS catches a
  forgotten filter.

Details, the table list and the reasoning are in `docs/security/access-control-matrix.md` §4.

### 3.4 Background processing

pg-boss (Postgres-backed) queues: `email.send`, `notification.fanout`, `file.scan`,
`retention.*` (sessions, uploads, logs, deleted accounts), `backup.nightly`, `search.reindex`.
Jobs are idempotent (keyed by a deterministic `singletonKey`) and retried with exponential backoff.
A failing email never rolls back the business transaction that triggered it: the transaction writes a
notification row and enqueues the job **in the same transaction** (pg-boss shares the connection), so
either both are committed or neither is.

### 3.5 Real-time messaging

```mermaid
sequenceDiagram
  participant A as Browser A
  participant API as API (REST + Socket.IO)
  participant DB as PostgreSQL
  participant Bb as Browser B
  A->>API: WS handshake (cookie, Origin)
  API->>API: getSession + status check, join room user:{A}
  A->>API: POST /api/v1/conversations/:id/messages {body, clientMessageId}
  API->>DB: tx: verify membership + not blocked, insert message (unique clientMessageId)
  DB-->>API: committed
  API-->>A: 201 message DTO (acknowledged only after commit)
  API-->>Bb: emit message:new to room user:{B}
  Bb->>API: socket conversation:read {conversationId, upTo}
  API->>DB: verify membership, update read marker
  API-->>A: emit conversation:read
```

- Clients never join arbitrary rooms: the server joins each socket to `user:{id}` only. Every
  conversation-scoped event (`typing`, `read`) re-verifies membership.
- Sender identity always comes from the session, never the payload.
- Sockets re-check session validity every 60 s and on every event (cached ≤ 30 s); suspension or
  revocation disconnects all of the user's sockets immediately (`io.in('user:id').disconnectSockets()`).
- Messages are plain text, rendered as text (no HTML). Message bodies are never logged.
- Horizontal scaling: add `@socket.io/postgres-adapter` (no Redis needed) when running > 1 instance.

### 3.6 File upload lifecycle

```mermaid
sequenceDiagram
  participant B as Browser
  participant API
  participant S3 as Object storage
  participant W as Worker
  participant AV as clamd
  B->>API: POST /api/v1/uploads {purpose, filename, size, contentType}
  API->>API: validate purpose allowlist, size, count, quota, sanitize name
  API->>API: insert files row (PENDING_UPLOAD), key = quarantine/{uuid}
  API-->>B: presigned PUT (5 min, content-type + content-length bound)
  B->>S3: PUT bytes
  B->>API: POST /api/v1/uploads/:id/complete
  API->>API: owner check, HEAD object (size), status → SCANNING, enqueue file.scan
  W->>S3: GET object
  W->>W: magic-byte detection, type allowlist for purpose, SVG/HTML/executable rejection
  W->>AV: INSTREAM scan (size/recursion limits)
  alt clean
    W->>S3: copy to files/{uuid}, delete quarantine object
    W->>W: status CLEAN, sha256 stored
  else rejected
    W->>S3: delete object
    W->>W: status REJECTED + security_event
  end
  B->>API: GET /api/v1/files/:id/download
  API->>API: policy via owning resource, status must be CLEAN
  API-->>B: 302 to presigned GET (60 s, Content-Disposition: attachment, nosniff)
```

Abandoned `PENDING_UPLOAD` rows and quarantine objects older than 24 h are removed by
`retention.uploads`. Stored object keys are random UUIDs; original names are stored only as sanitized
display metadata.

## 4. Web application internals

- **Routing:** React Router, route-level code splitting. Public routes, `/app/*` (authenticated workspace
  with client/freelancer sections) and `/admin/*` (separate layout and bundle chunk).
- **Server state:** TanStack Query; all API calls go through one `apiClient` that sends credentials,
  the CSRF header, and maps error envelopes to typed errors.
- **Forms:** React Hook Form + Zod schemas from `@devlance/shared`.
- **Client state:** Zustand only for UI shell state (active workspace, socket connection status).
- **Text:** copy organised in `src/content/*.ts` modules keyed by feature for later i18n.
- **No secrets:** only `VITE_PUBLIC_*` variables are read; the build is scanned for secret patterns.

## 5. Business state machines

State machines live in `packages/shared/src/state-machines/` and are enforced by services inside
transactions (`SELECT ... FOR UPDATE` on the row being transitioned). The frontend uses the same
definitions only to decide which buttons to show.

### 5.1 Job

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> PUBLISHED: publish (owner client, verified)
  DRAFT --> CANCELLED: cancel (owner)
  PUBLISHED --> PAUSED: pause (owner)
  PAUSED --> PUBLISHED: resume (owner)
  PUBLISHED --> CLOSED: close (owner) / proposal deadline + no hire (system)
  PAUSED --> CLOSED: close (owner)
  PUBLISHED --> AWARDED: award (owner, system tx)
  PAUSED --> AWARDED: award (owner, system tx)
  AWARDED --> PUBLISHED: offer declined/withdrawn (system)
  AWARDED --> IN_PROGRESS: contract accepted (system)
  IN_PROGRESS --> COMPLETED: contract completed (system)
  IN_PROGRESS --> CANCELLED: contract cancelled (system)
  PUBLISHED --> CANCELLED: cancel (owner)
  PAUSED --> CANCELLED: cancel (owner)
```

Proposals are accepted only in `PUBLISHED` and before `proposalDeadline`. Moderation is orthogonal:
`moderationState = ACTIVE | REMOVED` (admin with `jobs.moderate`); removed jobs disappear from public
listings regardless of status. `CLOSED`, `CANCELLED`, `COMPLETED` are terminal.

### 5.2 Proposal

| From | To | Actor |
|---|---|---|
| — | SUBMITTED | freelancer (eligible, job PUBLISHED, not own job, under daily limit, no existing proposal) |
| SUBMITTED | UNDER_REVIEW | system, when the job owner first opens it |
| SUBMITTED, UNDER_REVIEW | SHORTLISTED | job owner |
| SUBMITTED, UNDER_REVIEW, SHORTLISTED | REJECTED | job owner; system when job closes/cancels or another proposal is accepted |
| SUBMITTED, UNDER_REVIEW, SHORTLISTED | WITHDRAWN | proposal owner (not while an offer is pending on it) |
| SUBMITTED, UNDER_REVIEW, SHORTLISTED | ACCEPTED | system, when the freelancer accepts the contract offer |

Edits (amount, cover letter, duration) only in SUBMITTED. Amount changes after submission are not
possible; the contract amount is copied server-side from the proposal at award time.

### 5.3 Contract

```mermaid
stateDiagram-v2
  [*] --> PENDING_ACCEPTANCE: award (client) — atomic tx
  PENDING_ACCEPTANCE --> ACTIVE: accept (freelancer)
  PENDING_ACCEPTANCE --> CANCELLED: decline (freelancer) / withdraw offer (client)
  ACTIVE --> SUBMITTED_FOR_REVIEW: submit deliverable (freelancer)
  REVISION_REQUESTED --> SUBMITTED_FOR_REVIEW: submit deliverable (freelancer)
  SUBMITTED_FOR_REVIEW --> REVISION_REQUESTED: request revision (client)
  SUBMITTED_FOR_REVIEW --> ACTIVE: approve deliverable, work remains (client)
  SUBMITTED_FOR_REVIEW --> COMPLETED: approve + complete (client)
  ACTIVE --> COMPLETED: complete (client)
  ACTIVE --> CANCELLED: cancel with reason (either party)
  REVISION_REQUESTED --> CANCELLED: cancel with reason (either party)
  COMPLETED --> [*]
  CANCELLED --> [*]
```

Milestones (fixed-price): `PENDING → SUBMITTED → (REVISION_REQUESTED → SUBMITTED)* → APPROVED`.
Every transition writes a `contract_events` row (activity timeline).

**Award transaction:** lock job row `FOR UPDATE` → assert job `PUBLISHED|PAUSED`, proposal belongs to job
and is `SUBMITTED|UNDER_REVIEW|SHORTLISTED` → insert contract (`PENDING_ACCEPTANCE`, amount copied from
proposal) → job `AWARDED` → enqueue notifications. A partial unique index
`contracts(job_id) WHERE status NOT IN ('CANCELLED')` makes a second concurrent award fail at the
database even if application logic were wrong.

## 6. Money

Amounts are `BIGINT` minor units + `CHAR(3)` currency (`INR` default). Arithmetic uses `bigint` in
TypeScript; formatting uses `Intl.NumberFormat('en-IN', { style: 'currency', currency })`. No floating
point is used for money anywhere. Budget ranges: `budget_min_minor`, `budget_max_minor` with a CHECK
`min <= max`. Hourly jobs store `hourly_rate_min/max_minor` and `estimated_hours`.

## 7. Search

Jobs have a generated `search_vector tsvector` (title weight A, skills weight B, description weight C)
with a GIN index. Filters (category, skills, budget overlap, type, experience, posted-since) use B-tree
indexes. Ranking: `ts_rank_cd` for relevance, `published_at` for recency, `budget_max_minor` for budget.
Page size max 50, page number max 100, query length max 200. Queries are built with Prisma tagged
templates (`Prisma.sql`) only — never string concatenation.

## 8. Public-page rendering and SEO

The app is a SPA; public marketing pages (home, how it works, about, legal, help) are prerendered to
static HTML at build time. Job and freelancer detail pages are client-rendered with per-route
`<title>`/meta/canonical/JSON-LD; a sitemap is generated by the API from public jobs and profiles.
Phase 9 evaluates a Cloudflare Pages Function that injects job/profile metadata into the HTML shell for
crawlers and social previews (ADR-010). Private routes send `noindex` and are disallowed in
`robots.txt` (which is not a security control).

## 9. Observability

- Pino JSON logs with `requestId`, `userId` (when known), route, status, latency. Redaction paths cover
  `authorization`, `cookie`, `set-cookie`, `password*`, `token*`, `secret*`, message `body`.
- `security_events` table (auth successes/failures, permission denials, rate-limit hits, upload
  rejections, role changes, suspensions) and `audit_logs` (every admin write).
- Sentry for exceptions in API, worker and web (DSN is public by design; auth token is CI-only).
- Alerting: worker job `security.alerts` evaluates 5-minute windows (auth failures, 403s, 5xx) against
  configurable thresholds and notifies admins + Sentry.
