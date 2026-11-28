import { PrismaPg } from '@prisma/adapter-pg';
import { env } from '../config/env.js';
import { PrismaClient } from '../generated/prisma/client.js';

export { Prisma } from '../generated/prisma/client.js';
export type { PrismaClient } from '../generated/prisma/client.js';

/**
 * The API connects as `devlance_app` (non-owner, NOBYPASSRLS). The worker process passes its own
 * connection string so it runs as `devlance_worker`. The migrator role is never used at runtime.
 */
function createClient(connectionString: string, max: number) {
  const adapter = new PrismaPg({
    connectionString,
    max,
    // Bound pool waits so a saturated pool surfaces as a fast 503 instead of hanging requests.
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
  });
  return new PrismaClient({ adapter });
}

const connectionString =
  process.env['DEVLANCE_PROCESS'] === 'worker' && env.WORKER_DATABASE_URL
    ? env.WORKER_DATABASE_URL
    : env.DATABASE_URL;

export const prisma = createClient(connectionString, env.DATABASE_POOL_MAX);

export type Db = typeof prisma;
/** Transaction client type passed to services running inside `withUserContext`. */
export type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];
