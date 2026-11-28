# Authentication Architecture

Framework: **Better Auth 1.7.x** mounted inside the Express API at `/api/auth/*`, using the Prisma
adapter against our PostgreSQL database. Documentation verified 2026-11-28 (see ADR-004). We configure
the framework; we do not implement password hashing, token generation or TOTP ourselves.

## 1. Flows

```mermaid
sequenceDiagram
  participant B as Browser
  participant API as API (/api/auth via Better Auth)
  participant DB as PostgreSQL
  participant M as Mail (Mailpit/Resend)
  B->>API: POST /api/auth/sign-up/email {name, email, password}
  API->>DB: create user (status ACTIVE, emailVerified false) + credential account (scrypt)
  API->>M: verification email (single-use token, 24 h)
  API-->>B: identical 200 response whether or not the email existed
  B->>API: GET /api/auth/verify-email?token=…
  API->>DB: consume token, emailVerified = true
  B->>API: POST /api/auth/sign-in/email
  API->>API: hook: block SUSPENDED / PENDING_DELETION / DELETED
  API->>DB: create session row
  API-->>B: Set-Cookie devlance.session_token (HttpOnly; Secure; SameSite=Lax)
  B->>API: GET /api/v1/me (cookie)
  API->>DB: getSession → user → status check
```

| Flow | Mechanism |
|---|---|
| Registration | Email + password (min 12, max 128 chars) or Google. Primary role chosen in the UI is sent to `POST /api/v1/me/capabilities/:role` **after** sign-up; Better Auth never accepts role fields (`input: false`). |
| Email verification | `requireEmailVerification: true`, `sendOnSignUp: true`; links expire in 24 h; resend is rate-limited. |
| Sign-in | Email/password or Google. Unverified users cannot sign in with password (Better Auth). |
| Password reset | `requestPasswordReset` → single-use token (1 h) → `resetPassword`. Response is identical for unknown emails. `revokeSessionsOnPasswordReset: true`. Security notification email sent. |
| Session | DB session, 7-day expiry, refreshed daily (`updateAge`), `freshAge` 10 min for sensitive actions. Cookie cache disabled so revocation is immediate. |
| Sign-out | Deletes the session row. "Sign out everywhere" revokes all sessions. |
| Change password | Requires current password; revokes other sessions; notification email. |
| Change email | `changeEmail` with confirmation sent to the **current** address, then verification of the new one. Revoking other sessions on change is not implemented yet (KI-009). |
| Account deletion | Fresh session + password (or re-auth for OAuth users). Account moves to `PENDING_DELETION`, sessions revoked, 30-day grace, then anonymisation job. |
| MFA | Better Auth `twoFactor` plugin (TOTP + backup codes). Optional for users; **mandatory for staff**: admin routes return 403 `MFA_REQUIRED` until enabled. |
| Suspension | Admin action sets `status = SUSPENDED`, deletes all sessions, disconnects sockets; sign-in blocked by a `hooks.before` check that throws `APIError`. |
| Google OAuth | `socialProviders.google`; callback `{API_URL}/api/auth/callback/google`. Accounts linked only for verified Google emails. |

## 2. Security configuration

| Setting | Value | Reason |
|---|---|---|
| `secret` | `BETTER_AUTH_SECRET` (≥ 32 random bytes, per environment) | Signs cookies, encrypts TOTP secrets |
| `baseURL` | `API_PUBLIC_URL` | Correct callback URLs |
| `trustedOrigins` | `WEB_ORIGIN` only | CSRF origin validation and redirect allowlist |
| `advanced.cookiePrefix` | `devlance` | Namespaced cookies |
| `advanced.useSecureCookies` | true outside local development | Secure flag |
| `advanced.defaultCookieAttributes` | `httpOnly`, `sameSite: "lax"`, `path: "/"` | Session cookies unavailable to JavaScript |
| `advanced.ipAddress.ipAddressHeaders` | `["cf-connecting-ip", "x-forwarded-for"]` behind trusted proxy only | Accurate rate limiting |
| `rateLimit` | enabled in all environments, `storage: "database"`, custom rules for sign-in/sign-up/reset/verification | Shared across instances |
| `advanced.disableCSRFCheck` / `disableOriginCheck` | **never set** | Would disable CSRF protection |
| `telemetry` | `{ enabled: false }` (explicit) | No data sent to third parties |
| `user.additionalFields` | `status`, `primaryRole`, `activeWorkspace`, `deletionRequestedAt` — all `input: false` | Prevents mass assignment at sign-up |
| Password hashing | Better Auth default **scrypt** (memory-hard, OWASP-acceptable) | Avoids an extra native dependency; Argon2id can be configured via `emailAndPassword.password` if required later |

## 3. How the Express API uses sessions

```ts
const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
```

The `authenticate` middleware attaches `{ user, session }` to `req.auth`; `requireActive` rejects any
status other than `ACTIVE`; `requireVerified` rejects unverified email for marketplace actions;
`requireStaff(permission)` loads staff permissions from the database on each request (no permissions are
stored in cookies or tokens) and enforces MFA and session age.

The Better Auth handler is mounted **before** `express.json()` as the documentation requires.

## 4. Super administrator provisioning

```
npm run admin:provision -w @devlance/api -- --email owner@example.com
```

The script runs locally against the target database with migrator credentials, requires the user to
already exist with a verified email, assigns the built-in "Super administrator" role, writes an audit log
entry with actor `system:cli`, and prints the next step (enable TOTP before admin pages unlock). There are
no default credentials anywhere.
