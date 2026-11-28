import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client.js';

/**
 * Owner-role client used ONLY to arrange fixtures and inspect state in tests. The application
 * under test always uses its own restricted `devlance_app` role.
 */
export const migrator = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env['MIGRATION_DATABASE_URL'] ?? '' }),
});

const DATA_TABLES = [
  'users',
  'jobs',
  'files',
  'reports',
  'audit_logs',
  'security_events',
  'platform_settings',
  'contact_messages',
  'rate_limit_counters',
  'rate_limits',
  'verifications',
];

export async function resetDatabase(): Promise<void> {
  const url = new URL(process.env['MIGRATION_DATABASE_URL'] ?? '');
  // Hard guard: never truncate anything but the dedicated test database.
  if (!url.pathname.endsWith('_test'))
    throw new Error('resetDatabase refused: not a *_test database');
  await migrator.$executeRawUnsafe(
    `TRUNCATE ${DATA_TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`,
  );
  await migrator.$executeRawUnsafe(`DELETE FROM staff_roles WHERE is_system = false`);
  await migrator.$executeRawUnsafe(`DELETE FROM pgboss.job`).catch(() => undefined);
}
