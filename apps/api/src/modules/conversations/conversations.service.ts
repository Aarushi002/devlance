import type { z } from 'zod';
import type { conversationListQuery, sendMessageSchema } from '@devlance/shared';
import { Prisma, prisma, type Tx } from '../../db/client.js';
import { withUserContext } from '../../db/context.js';
import type { Actor } from '../../http/context.js';
import { errors } from '../../http/errors.js';
import { consume } from '../../http/middleware/rate-limit.js';
import {
  createNotification,
  publishNotifications,
  type CreatedNotification,
} from '../../services/notifications.js';
import { emitToUser } from '../../sockets/index.js';
import { assertAttachableFiles } from '../files/files.service.js';

const MESSAGE_EDIT_WINDOW_MS = 15 * 60 * 1000;
/** New-message emails are batched per conversation per hour via the notification dedupe key. */
const MESSAGE_NOTIFICATION_BUCKET_MS = 60 * 60 * 1000;

const pair = (a: string, b: string) => (a < b ? { low: a, high: b } : { low: b, high: a });

async function isBlocked(tx: Tx, a: string, b: string) {
  return (
    (await tx.userBlock.count({
      where: {
        OR: [
          { blockerId: a, blockedId: b },
          { blockerId: b, blockedId: a },
        ],
      },
    })) > 0
  );
}

/**
 * A conversation may only be started between users who have a real engagement: a proposal on one
 * of the other's jobs, an invitation, or a contract. This prevents cold spam to arbitrary users.
 */
async function hasEngagement(tx: Tx, a: string, b: string): Promise<boolean> {
  const [proposals, invitations, contracts] = await Promise.all([
    tx.proposal.count({
      where: {
        OR: [
          { freelancerId: a, job: { clientId: b } },
          { freelancerId: b, job: { clientId: a } },
        ],
      },
    }),
    tx.jobInvitation.count({
      where: {
        OR: [
          { clientId: a, freelancerId: b },
          { clientId: b, freelancerId: a },
        ],
      },
    }),
    tx.contract.count({
      where: {
        OR: [
          { clientId: a, freelancerId: b },
          { clientId: b, freelancerId: a },
        ],
      },
    }),
  ]);
  return proposals + invitations + contracts > 0;
}

export async function startConversation(actor: Actor, otherUserId: string, jobId: string | null) {
  if (otherUserId === actor.userId)
    throw errors.validation([{ path: 'userId', message: 'You cannot message yourself.' }]);
  return withUserContext(actor.userId, async (tx) => {
    const other = await tx.user.findUnique({
      where: { id: otherUserId },
      select: { status: true },
    });
    if (!other || other.status !== 'ACTIVE') throw errors.notFound('user');
    const { low, high } = pair(actor.userId, otherUserId);
    const existing = await tx.conversation.findUnique({
      where: { userLowId_userHighId: { userLowId: low, userHighId: high } },
      select: { id: true },
    });
    if (existing) return existing;
    if (await isBlocked(tx, actor.userId, otherUserId))
      throw errors.forbidden('You cannot message this user.');
    if (!(await hasEngagement(tx, actor.userId, otherUserId))) {
      throw errors.forbidden(
        'You can message someone once there is a proposal, invitation or contract between you.',
      );
    }
    if (jobId) {
      const job = await tx.job.findFirst({
        where: { id: jobId, clientId: { in: [actor.userId, otherUserId] } },
        select: { id: true },
      });
      if (!job) jobId = null;
    }
    try {
      return await tx.conversation.create({
        data: {
          userLowId: low,
          userHighId: high,
          jobId,
          participants: { create: [{ userId: low }, { userId: high }] },
        },
        select: { id: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return tx.conversation.findUniqueOrThrow({
          where: { userLowId_userHighId: { userLowId: low, userHighId: high } },
          select: { id: true },
        });
      }
      throw error;
    }
  });
}

export async function listConversations(
  actor: Actor,
  query: z.infer<typeof conversationListQuery>,
) {
  return withUserContext(actor.userId, async (tx) => {
    const search = query.q
      ? {
          OR: [
            {
              userLow: { name: { contains: query.q, mode: 'insensitive' as const } },
              userLowId: { not: actor.userId },
            },
            {
              userHigh: { name: { contains: query.q, mode: 'insensitive' as const } },
              userHighId: { not: actor.userId },
            },
            {
              messages: {
                some: {
                  body: { contains: query.q, mode: 'insensitive' as const },
                  deletedAt: null,
                },
              },
            },
          ],
        }
      : {};
    const rows = await tx.conversation.findMany({
      where: { OR: [{ userLowId: actor.userId }, { userHighId: actor.userId }], ...search },
      orderBy: [{ lastMessageAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      select: {
        id: true,
        lastMessageAt: true,
        job: { select: { id: true, title: true } },
        userLow: { select: { id: true, name: true, image: true } },
        userHigh: { select: { id: true, name: true, image: true } },
        participants: { where: { userId: actor.userId }, select: { lastReadAt: true } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { body: true, senderId: true, createdAt: true, deletedAt: true },
        },
      },
    });
    const page = rows.slice(0, query.limit);
    const unreadRows = await unreadByConversation(
      tx,
      actor.userId,
      page.map((c) => c.id),
    );
    const unread = page.map((c) => unreadRows.get(c.id) ?? 0);
    return {
      items: page.map((c, i) => {
        const other = c.userLow.id === actor.userId ? c.userHigh : c.userLow;
        const last = c.messages[0];
        return {
          id: c.id,
          job: c.job,
          otherUser: other,
          lastMessageAt: c.lastMessageAt,
          lastMessage: last
            ? {
                preview: last.deletedAt ? 'Message deleted' : last.body.slice(0, 120),
                fromMe: last.senderId === actor.userId,
                createdAt: last.createdAt,
              }
            : null,
          unreadCount: unread[i] ?? 0,
        };
      }),
      nextCursor: rows.length > query.limit ? (page[page.length - 1]?.id ?? null) : null,
    };
  });
}

const messageSelect = {
  id: true,
  conversationId: true,
  senderId: true,
  body: true,
  clientMessageId: true,
  editedAt: true,
  deletedAt: true,
  createdAt: true,
  attachments: {
    select: {
      file: { select: { id: true, originalName: true, detectedType: true, status: true } },
    },
  },
} satisfies Prisma.MessageSelect;

type MessageRow = Prisma.MessageGetPayload<{ select: typeof messageSelect }>;

function toMessage(m: MessageRow) {
  const deleted = !!m.deletedAt;
  return {
    id: m.id,
    conversationId: m.conversationId,
    senderId: m.senderId,
    body: deleted ? '' : m.body,
    clientMessageId: m.clientMessageId,
    editedAt: m.editedAt,
    deleted,
    createdAt: m.createdAt,
    attachments: deleted
      ? []
      : m.attachments
          .filter((a) => a.file.status === 'CLEAN')
          .map((a) => ({
            id: a.file.id,
            name: a.file.originalName,
            type: a.file.detectedType,
            url: `/api/v1/files/${a.file.id}/download`,
          })),
  };
}

async function getConversationForParticipant(tx: Tx, actor: Actor, conversationId: string) {
  // RLS returns the row only to its two participants.
  const conversation = await tx.conversation.findUnique({
    where: { id: conversationId },
    select: {
      id: true,
      userLowId: true,
      userHighId: true,
      job: { select: { id: true, title: true } },
      userLow: { select: { id: true, name: true, image: true, status: true } },
      userHigh: { select: { id: true, name: true, image: true, status: true } },
      participants: { select: { userId: true, lastReadMessageId: true, lastReadAt: true } },
    },
  });
  if (!conversation) throw errors.notFound('conversation');
  const otherId =
    conversation.userLowId === actor.userId ? conversation.userHighId : conversation.userLowId;
  return { conversation, otherId };
}

export async function getConversation(
  actor: Actor,
  conversationId: string,
  cursor: string | undefined,
  limit: number,
) {
  return withUserContext(actor.userId, async (tx) => {
    const { conversation, otherId } = await getConversationForParticipant(
      tx,
      actor,
      conversationId,
    );
    const rows = await tx.message.findMany({
      where: { conversationId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: messageSelect,
    });
    const page = rows.slice(0, limit);
    const other =
      conversation.userLow.id === otherId ? conversation.userLow : conversation.userHigh;
    const blocked = await isBlocked(tx, actor.userId, otherId);
    const blockedByMe =
      (await tx.userBlock.count({ where: { blockerId: actor.userId, blockedId: otherId } })) > 0;
    return {
      id: conversation.id,
      job: conversation.job,
      otherUser: {
        id: other.id,
        name: other.name,
        image: other.image,
        active: other.status === 'ACTIVE',
      },
      otherLastRead: conversation.participants.find((p) => p.userId === otherId) ?? null,
      canSend: !blocked && other.status === 'ACTIVE',
      blockedByMe,
      messages: page.map(toMessage).reverse(),
      nextCursor: rows.length > limit ? (page[page.length - 1]?.id ?? null) : null,
    };
  });
}

/**
 * Persists a message, then (after commit) pushes it to both participants' sockets. Idempotent:
 * re-sending with the same clientMessageId returns the stored message instead of a duplicate.
 */
export async function sendMessage(
  actor: Actor,
  conversationId: string,
  input: z.infer<typeof sendMessageSchema>,
) {
  await consume('messageDaily', `u:${actor.userId}`, { userId: actor.userId });
  let notification: CreatedNotification | null = null;
  let recipientId = '';
  const message = await withUserContext(actor.userId, async (tx) => {
    const existing = await tx.message.findUnique({
      where: {
        senderId_clientMessageId: {
          senderId: actor.userId,
          clientMessageId: input.clientMessageId,
        },
      },
      select: messageSelect,
    });
    if (existing) {
      if (existing.conversationId !== conversationId)
        throw errors.conflict('Duplicate message id.');
      return existing;
    }
    const { conversation, otherId } = await getConversationForParticipant(
      tx,
      actor,
      conversationId,
    );
    recipientId = otherId;
    const other =
      conversation.userLow.id === otherId ? conversation.userLow : conversation.userHigh;
    if (other.status !== 'ACTIVE')
      throw errors.forbidden('This user can no longer receive messages.');
    if (await isBlocked(tx, actor.userId, otherId))
      throw errors.forbidden('You cannot message this user.');
    await assertAttachableFiles(tx, actor.userId, input.attachmentFileIds, 'MESSAGE_ATTACHMENT');
    const created = await tx.message.create({
      data: {
        conversationId,
        senderId: actor.userId,
        body: input.body,
        clientMessageId: input.clientMessageId,
        attachments: { create: input.attachmentFileIds.map((fileId) => ({ fileId })) },
      },
      select: messageSelect,
    });
    await tx.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: created.createdAt },
    });
    await tx.conversationParticipant.updateMany({
      where: { conversationId, userId: actor.userId },
      data: { lastReadMessageId: created.id, lastReadAt: created.createdAt },
    });
    const bucket = Math.floor(Date.now() / MESSAGE_NOTIFICATION_BUCKET_MS);
    notification = await createNotification(tx, {
      userId: otherId,
      type: 'MESSAGE_RECEIVED',
      title: `New message from ${actor.name}`,
      // The message body is deliberately not copied into notifications or emails.
      body: conversation.job ? `About "${conversation.job.title}"` : '',
      link: `/app/messages/${conversationId}`,
      dedupeKey: `message:${conversationId}:${bucket}`,
    });
    return created;
  });
  const dto = toMessage(message);
  if (recipientId) {
    emitToUser(recipientId, 'message:new', dto);
    emitToUser(actor.userId, 'message:new', dto);
    publishNotifications([notification]);
  }
  return dto;
}

export async function editMessage(actor: Actor, messageId: string, body: string) {
  const { dto, otherId } = await withUserContext(actor.userId, async (tx) => {
    const message = await tx.message.findFirst({
      where: { id: messageId, senderId: actor.userId, deletedAt: null },
      select: { createdAt: true, conversationId: true },
    });
    if (!message) throw errors.notFound('message');
    if (Date.now() - message.createdAt.getTime() > MESSAGE_EDIT_WINDOW_MS)
      throw errors.invalidTransition('Messages can be edited for 15 minutes.');
    const updated = await tx.message.update({
      where: { id: messageId },
      data: { body, editedAt: new Date() },
      select: messageSelect,
    });
    const { otherId: other } = await getConversationForParticipant(
      tx,
      actor,
      message.conversationId,
    );
    return { dto: toMessage(updated), otherId: other };
  });
  emitToUser(otherId, 'message:updated', dto);
  emitToUser(actor.userId, 'message:updated', dto);
  return dto;
}

export async function deleteMessage(actor: Actor, messageId: string) {
  const { dto, otherId } = await withUserContext(actor.userId, async (tx) => {
    const message = await tx.message.findFirst({
      where: { id: messageId, senderId: actor.userId, deletedAt: null },
      select: { conversationId: true },
    });
    if (!message) throw errors.notFound('message');
    const updated = await tx.message.update({
      where: { id: messageId },
      data: { deletedAt: new Date(), body: '' },
      select: messageSelect,
    });
    await tx.messageAttachment.deleteMany({ where: { messageId } });
    const { otherId: other } = await getConversationForParticipant(
      tx,
      actor,
      message.conversationId,
    );
    return { dto: toMessage(updated), otherId: other };
  });
  emitToUser(otherId, 'message:updated', dto);
  emitToUser(actor.userId, 'message:updated', dto);
}

export async function markRead(actor: Actor, conversationId: string, messageId: string) {
  const result = await withUserContext(actor.userId, async (tx) => {
    const { otherId } = await getConversationForParticipant(tx, actor, conversationId);
    const message = await tx.message.findFirst({
      where: { id: messageId, conversationId },
      select: { id: true, createdAt: true },
    });
    if (!message) throw errors.notFound('message');
    await tx.conversationParticipant.updateMany({
      where: {
        conversationId,
        userId: actor.userId,
        OR: [{ lastReadAt: null }, { lastReadAt: { lt: message.createdAt } }],
      },
      data: { lastReadMessageId: message.id, lastReadAt: message.createdAt },
    });
    return { otherId, readAt: message.createdAt };
  });
  emitToUser(result.otherId, 'conversation:read', {
    conversationId,
    userId: actor.userId,
    messageId,
    readAt: result.readAt,
  });
}

/** Typing indicator: membership is verified before anything is relayed. */
export async function relayTyping(actor: Actor, conversationId: string) {
  const otherId = await withUserContext(
    actor.userId,
    async (tx) => (await getConversationForParticipant(tx, actor, conversationId)).otherId,
  );
  emitToUser(otherId, 'conversation:typing', { conversationId, userId: actor.userId });
}

/** Unread counts for many conversations in one query (no N+1). RLS applies to raw SQL too. */
async function unreadByConversation(
  tx: Tx,
  userId: string,
  conversationIds: string[] | null,
): Promise<Map<string, number>> {
  const filter = conversationIds
    ? Prisma.sql`AND m.conversation_id = ANY(${conversationIds}::uuid[])`
    : Prisma.empty;
  const rows = await tx.$queryRaw<{ conversation_id: string; unread: bigint }[]>`
    SELECT m.conversation_id, count(*) AS unread
      FROM messages m
      JOIN conversation_participants p ON p.conversation_id = m.conversation_id AND p.user_id = ${userId}::uuid
     WHERE m.sender_id <> ${userId}::uuid AND m.deleted_at IS NULL
       AND (p.last_read_at IS NULL OR m.created_at > p.last_read_at)
       ${filter}
     GROUP BY m.conversation_id`;
  return new Map(rows.map((r) => [r.conversation_id, Number(r.unread)]));
}

export async function unreadMessageCount(actor: Actor) {
  return withUserContext(actor.userId, async (tx) => {
    const counts = await unreadByConversation(tx, actor.userId, null);
    return [...counts.values()].reduce((a, b) => a + b, 0);
  });
}

// ----------------------------------------------------------------------------- blocks

export async function blockUser(actor: Actor, userId: string) {
  if (userId === actor.userId)
    throw errors.validation([{ path: 'userId', message: 'You cannot block yourself.' }]);
  const exists = await prisma.user.count({ where: { id: userId } });
  if (!exists) throw errors.notFound('user');
  await prisma.userBlock.upsert({
    where: { blockerId_blockedId: { blockerId: actor.userId, blockedId: userId } },
    create: { blockerId: actor.userId, blockedId: userId },
    update: {},
  });
}

export async function unblockUser(actor: Actor, userId: string) {
  await prisma.userBlock.deleteMany({ where: { blockerId: actor.userId, blockedId: userId } });
}
