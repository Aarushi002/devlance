# Local Development

Everything runs on your computer with Docker; no external accounts are needed.

## 1. Install the prerequisites (once)

| Tool | Version | How to check |
|---|---|---|
| Node.js | 26 LTS (pinned in `.nvmrc`) | `node -v` |
| Git | any recent | `git --version` |
| Docker Desktop | running | `docker version` |

## 2. First-time setup

Run these from the project folder (`D:\Desktop\Projects\Demo-Sample`):

```powershell
npm ci
```

```powershell
Copy-Item .env.example .env; Copy-Item apps/api/.env.example apps/api/.env; Copy-Item apps/web/.env.example apps/web/.env
```

Generate a local auth secret and paste it into `apps/api/.env` as `BETTER_AUTH_SECRET=`:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Start the local services (database, file storage, email catcher, malware scanner):

```powershell
npm run services:up
```

The first start of ClamAV downloads virus signatures and can take a few minutes.

Create the database tables, job queues and storage bucket, then load sample data:

```powershell
npm run db:deploy -w @devlance/api; npm run db:queue -w @devlance/api; npm run storage:setup -w @devlance/api; npm run db:seed
```

## 3. Run the application

```powershell
npm run dev
```

| URL | What |
|---|---|
| http://localhost:5173 | The website (API calls are proxied to port 4000) |
| http://localhost:8025 | Mailpit: every email the app sends locally |
| http://localhost:4000/api/v1/health/ready | API readiness |

## 4. Sample accounts (local development only)

All seeded accounts use the password **`DevLance-local-2026!`**. This password exists only in the
local seed (`apps/api/prisma/seed.ts`), which refuses to run against any non-local database.

| Email | What it shows |
|---|---|
| `client.a@devlance.test` | Client with open jobs, an active contract with work to review, messages |
| `client.b@devlance.test`, `client.c@devlance.test` | Other clients (cross-user checks) |
| `freelancer.a@devlance.test` … `freelancer.e@devlance.test` | Freelancers with complete profiles and portfolios |
| `hybrid@devlance.test` | Uses both workspaces; has a pending contract offer |
| `admin@devlance.test` | Super administrator — enable two-factor in Settings → Security to unlock admin pages |
| `moderator@devlance.test` | Limited staff role (reports, jobs, reviews) |
| `suspended@devlance.test` | Suspended account (cannot sign in) |
| `unverified@devlance.test` | Email not verified |

## 5. Everyday commands

| Command | Purpose |
|---|---|
| `npm test` | Unit + integration tests (uses the separate `devlance_test` database) |
| `npm run lint`, `npm run typecheck`, `npm run format` | Code quality |
| `npm run db:seed` | Add sample data (skips if already present) |
| `npm run services:down` | Stop Docker services (data is kept in Docker volumes) |

### Changing the database schema

Edit `apps/api/prisma/schema.prisma`, then generate a migration non-interactively and review it:

```powershell
cd apps/api; npx prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma --script
```

Save the output as `prisma/migrations/<timestamp>_<name>/migration.sql`, add any grants/RLS SQL by
hand, then run `npm run db:deploy -w @devlance/api`.
