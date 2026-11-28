import { prisma, type Tx } from './client.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Runs `fn` inside a transaction whose PostgreSQL session variable `app.user_id` identifies the
 * acting user, so row-level security policies apply (docs/security/access-control-matrix.md §4).
 *
 * `set_config(..., true)` is TRANSACTION-LOCAL: when the transaction ends the setting is
 * discarded, so a pooled connection handed to the next request never carries this user's
 * context. Code outside this helper sees no rows in RLS-protected tables (fail closed).
 */
export async function withUserContext<T>(
  userId: string | null,
  fn: (tx: Tx) => Promise<T>,
  options: {
    isolationLevel?: 'ReadCommitted' | 'RepeatableRead' | 'Serializable';
    timeoutMs?: number;
  } = {},
): Promise<T> {
  if (userId !== null && !UUID.test(userId)) {
    throw new Error('withUserContext requires a UUID user id');
  }
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.user_id', ${userId ?? ''}, true)`;
      return fn(tx);
    },
    {
      isolationLevel: options.isolationLevel ?? 'ReadCommitted',
      timeout: options.timeoutMs ?? 10_000,
      maxWait: 5_000,
    },
  );
}
