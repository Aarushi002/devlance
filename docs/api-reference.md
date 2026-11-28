# API Reference

Base path: `/api/v1`. Authentication endpoints: `/api/auth/*` (Better Auth). The complete,
machine-readable contract is the **OpenAPI 3.1 document generated from the same Zod schemas the server
validates with** (`GET /api/v1/openapi.json`, served in development and staging; in production only to
authenticated staff with `settings.manage`). This page documents the conventions; the per-endpoint access
rules, ownership rules and rate limits are in
[`security/access-control-matrix.md`](security/access-control-matrix.md) §3.

## Conventions

| Topic | Rule |
|---|---|
| Format | JSON only (`Content-Type: application/json`); other content types on bodies → 415 |
| Body size | 100 kB (uploads go directly to object storage) |
| IDs | UUID strings; validated as UUID in params (invalid → 400, not 404/500) |
| Money | `{ "amountMinor": "250000", "currency": "INR" }` — minor units as a **string** (bigint-safe) |
| Timestamps | ISO 8601 UTC strings |
| Unknown fields | Rejected with 400 `VALIDATION_FAILED` (strict schemas) |
| Pagination | Lists: `?page=1&pageSize=20` (max 50, page ≤ 100) → `{ items, page, pageSize, total }`. Feeds (messages, notifications): `?cursor=…&limit=…` → `{ items, nextCursor }` |
| Correlation | Every response carries `X-Request-Id`; error bodies include it |
| CSRF | Unsafe methods require an allowlisted `Origin` (browsers send it automatically) |
| Caching | Authenticated responses: `Cache-Control: private, no-store`. Public catalogue: `public, max-age=60` |

## Success envelope

```json
{ "data": { … } }
```

## Error envelope

```json
{ "error": { "code": "FORBIDDEN", "message": "You do not have access to this resource.", "requestId": "…", "details": [] } }
```

`details` is present only for `VALIDATION_FAILED` (field paths and messages, never echoing input).

## Stable error codes

| HTTP | Code | Meaning |
|---|---|---|
| 400 | `VALIDATION_FAILED` | Schema validation failed |
| 401 | `UNAUTHENTICATED` | No valid session |
| 403 | `FORBIDDEN` | Authenticated but not allowed (also used for others' resources where existence is already public) |
| 403 | `ACCOUNT_SUSPENDED` | Account suspended |
| 403 | `EMAIL_NOT_VERIFIED` | Action needs a verified email |
| 403 | `MFA_REQUIRED` | Staff route without TOTP enabled |
| 403 | `REAUTH_REQUIRED` | Sensitive action needs a fresh session |
| 403 | `CAPABILITY_REQUIRED` | Needs client or freelancer capability |
| 403 | `PROFILE_INCOMPLETE` | Freelancer bidding requirements not met |
| 404 | `NOT_FOUND` | Missing **or not visible to you** (private resources never reveal existence) |
| 409 | `INVALID_STATE_TRANSITION` | State machine rejects the action |
| 409 | `CONFLICT` | Unique constraint (duplicate proposal, review, etc.) |
| 413 | `PAYLOAD_TOO_LARGE` | Body or file too large |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Non-JSON body / disallowed file type |
| 422 | `LIMIT_REACHED` | Daily proposal limit, storage quota |
| 429 | `RATE_LIMITED` | Rate limit hit (`Retry-After` header) |
| 500 | `INTERNAL_ERROR` | Unexpected error (details only in server logs) |
| 503 | `SERVICE_UNAVAILABLE` | Readiness failure |

## Modules

Auth integration (`/api/auth/*`), users (`/me`), profiles (`/freelancers`, `/me/*-profile`), taxonomy
(`/categories`, `/skills`), portfolio (`/me/portfolio`), jobs (`/jobs`, `/me/jobs`), saved jobs
(`/me/saved-jobs`), invitations, proposals, contracts (milestones, deliverables, events), reviews,
conversations and messages, blocks, notifications, uploads and files, reports, contact, admin
(`/admin/*`), health (`/health`, `/health/ready`), sitemap.

Each endpoint's request/response schema, status codes and examples are generated into the OpenAPI
document as modules are implemented; `IMPLEMENTATION_STATUS.md` tracks which modules exist.
