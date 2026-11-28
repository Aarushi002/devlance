import { defineConfig } from 'prisma/config';

/**
 * Prisma CLI configuration (migrations). The CLI connects with the MIGRATOR role, which owns
 * the schema. The running API never uses these credentials: it connects as the restricted
 * `devlance_app` role through `DATABASE_URL` (see src/db/client.ts).
 *
 * Environment variables are loaded by the npm scripts / shell; nothing is read from .env here
 * implicitly so that production migrations only ever use explicitly provided credentials.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx --conditions=development prisma/seed.ts',
  },
  datasource: {
    url: process.env['MIGRATION_DATABASE_URL'] ?? '',
    shadowDatabaseUrl: process.env['SHADOW_DATABASE_URL'],
  },
});
