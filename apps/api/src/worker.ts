// The worker connects to PostgreSQL as `devlance_worker` (see src/db/client.ts).
process.env['DEVLANCE_PROCESS'] = 'worker';

const { env } = await import('./config/env.js');
const { logger } = await import('./lib/logger.js');
const { createBoss } = await import('./jobs/queue.js');
const { registerJobHandlers } = await import('./jobs/handlers.js');
const { prisma } = await import('./db/client.js');

const boss = createBoss(env.WORKER_DATABASE_URL ?? env.DATABASE_URL, 'worker');
await boss.start();
await registerJobHandlers(boss);
logger.info('worker started');

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, 'worker shutting down');
  const force = setTimeout(() => process.exit(1), 30_000);
  force.unref();
  await boss.stop({ graceful: true });
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
