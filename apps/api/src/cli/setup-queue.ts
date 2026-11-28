/**
 * Installs/upgrades the pg-boss schema and creates every queue. Runs at deploy time with the
 * MIGRATOR credentials (the runtime roles cannot run DDL). Idempotent.
 *
 *   npm run db:queue -w @devlance/api
 */
import { createBoss, queues } from '../jobs/queue.js';

const url = process.env['MIGRATION_DATABASE_URL'];
if (!url) {
  console.error('MIGRATION_DATABASE_URL is required');
  process.exit(1);
}

const boss = createBoss(url, 'setup');
await boss.start();
const existing = new Set((await boss.getQueues()).map((q) => q.name));
for (const [name, options] of Object.entries(queues)) {
  if (existing.has(name)) await boss.updateQueue(name, options);
  else await boss.createQueue(name, options);
  console.log(`queue ready: ${name}`);
}
await boss.stop({ graceful: true });
console.log('pg-boss schema and queues are up to date');
