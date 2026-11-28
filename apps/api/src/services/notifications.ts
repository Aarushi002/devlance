import { randomUUID } from 'node:crypto';
import type { NotificationType } from '@devlance/shared';
import type { Tx } from '../db/client.js';
import { enqueue } from '../jobs/queue.js';
import { emitToUser } from '../sockets/index.js';

export interface NotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  /** In-app path only (validated to start with '/'). */
  link?: string;
  /** Unique per user: retries and duplicate events never create a second notification. */
  dedupeKey: string;
  data?: Record<string, string | number | boolean | null>;
}

export interface CreatedNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  createdAt: Date;
}

/**
 * Inserts the in-app notification and enqueues its (preference-checked) email in the SAME
 * transaction as the business change. Returns null when the dedupe key already exists.
 * Call `publishNotifications` after the transaction commits to push them in real time.
 */
export async function createNotification(
  tx: Tx,
  input: NotificationInput,
): Promise<CreatedNotification | null> {
  if (input.link && !input.link.startsWith('/'))
    throw new Error('notification links must be in-app paths');
  // Inserted through a narrow SECURITY DEFINER function (see migration 20261128140000): the
  // sender may create the recipient's notification but can never read it back.
  const id = randomUUID();
  const createdAt = new Date();
  const [result] = await tx.$queryRaw<{ created: boolean }[]>`
    SELECT create_notification(${id}::uuid, ${input.userId}::uuid, ${input.type}::"NotificationType", ${input.title},
           ${input.body ?? ''}, ${input.link ?? null}, ${JSON.stringify(input.data ?? {})}::jsonb, ${input.dedupeKey},
           ${createdAt}::timestamptz) AS created`;
  const inserted = result?.created === true ? 1 : 0;
  const created: CreatedNotification | null =
    inserted === 1
      ? {
          id,
          userId: input.userId,
          type: input.type,
          title: input.title,
          body: input.body ?? '',
          link: input.link ?? null,
          createdAt,
        }
      : null;
  if (created) {
    await enqueue(
      'notification.email',
      { notificationId: created.id },
      { tx, singletonKey: created.id },
    );
  }
  return created;
}

/** Emits committed notifications to their recipients' sockets. */
export function publishNotifications(notifications: (CreatedNotification | null)[]): void {
  for (const n of notifications) {
    if (n) emitToUser(n.userId, 'notification:new', n);
  }
}
