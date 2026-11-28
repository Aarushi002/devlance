import { PgBoss, fromPrisma, type SendOptions } from 'pg-boss';
import { env } from '../config/env.js';
import type { Tx } from '../db/client.js';
import { logger } from '../lib/logger.js';

/**
 * Durable background jobs (pg-boss, Postgres-backed). Queues are created at deploy time by
 * `npm run db:queue` with migrator credentials, because creating a queue performs DDL that the
 * runtime roles are deliberately not allowed to run.
 */
export const QUEUE_SCHEMA = 'pgboss';

export const queues = {
  'email.send': {
    retryLimit: 5,
    retryDelay: 30,
    retryBackoff: true,
    expireInSeconds: 120,
    // Emails contain single-use links; keep completed job payloads only briefly.
    deleteAfterSeconds: 3_600,
  },
  'notification.email': {
    retryLimit: 5,
    retryDelay: 30,
    retryBackoff: true,
    deleteAfterSeconds: 3_600,
  },
  'file.scan': {
    retryLimit: 4,
    retryDelay: 20,
    retryBackoff: true,
    expireInSeconds: 600,
    deleteAfterSeconds: 86_400,
  },
  'maintenance.retention': {
    retryLimit: 2,
    retryDelay: 300,
    expireInSeconds: 1_800,
    deleteAfterSeconds: 604_800,
  },
  'maintenance.publish-reviews': { retryLimit: 2, retryDelay: 300, deleteAfterSeconds: 604_800 },
  'maintenance.expire-jobs': { retryLimit: 2, retryDelay: 300, deleteAfterSeconds: 604_800 },
  'security.alerts': { retryLimit: 1, retryDelay: 60, deleteAfterSeconds: 604_800 },
  'backup.nightly': {
    retryLimit: 2,
    retryDelay: 600,
    expireInSeconds: 3_600,
    deleteAfterSeconds: 2_592_000,
  },
} as const;
export type QueueName = keyof typeof queues;

export interface JobPayloads {
  'email.send': { to: string; subject: string; text: string; html: string };
  'notification.email': { notificationId: string };
  'file.scan': { fileId: string };
  'maintenance.retention': Record<string, never>;
  'maintenance.publish-reviews': Record<string, never>;
  'maintenance.expire-jobs': Record<string, never>;
  'security.alerts': Record<string, never>;
  'backup.nightly': Record<string, never>;
}

let boss: PgBoss | null = null;
let starting: Promise<PgBoss> | null = null;

export function createBoss(connectionString: string, role: 'api' | 'worker' | 'setup'): PgBoss {
  const instance = new PgBoss({
    connectionString,
    schema: QUEUE_SCHEMA,
    application_name: `devlance-${role}`,
    migrate: role === 'setup',
    createSchema: role === 'setup',
    supervise: role === 'worker',
    schedule: role === 'worker',
    max: role === 'api' ? 3 : 5,
  });
  instance.on('error', (error: unknown) => logger.error({ err: error }, 'job queue error'));
  return instance;
}

/** Lazily started sender used by the API process (no supervision, no scheduling). */
export async function getQueue(): Promise<PgBoss> {
  if (boss) return boss;
  starting ??= (async () => {
    const instance = createBoss(env.DATABASE_URL, 'api');
    await instance.start();
    boss = instance;
    return instance;
  })();
  return starting;
}

/**
 * Enqueue a job. When `tx` is given the job is inserted in the same database transaction as the
 * business write, so it is committed (or rolled back) together with it.
 */
export async function enqueue<Q extends QueueName>(
  name: Q,
  data: JobPayloads[Q],
  options: { tx?: Tx; singletonKey?: string; startAfter?: Date } = {},
): Promise<void> {
  const queue = await getQueue();
  const sendOptions: SendOptions = {};
  if (options.singletonKey) sendOptions.singletonKey = options.singletonKey;
  if (options.startAfter) sendOptions.startAfter = options.startAfter;
  if (options.tx) sendOptions.db = fromPrisma(options.tx);
  await queue.send(name, data, sendOptions);
}

export async function stopQueue(): Promise<void> {
  if (boss) await boss.stop({ graceful: true });
  boss = null;
  starting = null;
}
