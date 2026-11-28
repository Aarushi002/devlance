import express from 'express';
import { z } from 'zod';
import {
  conversationListQuery,
  cursorQuery,
  editMessageSchema,
  idParams,
  idSchema,
  sendMessageSchema,
  socketReadSchema,
  socketTypingSchema,
  startConversationSchema,
} from '@devlance/shared';
import type { Socket } from 'socket.io';
import { prisma } from '../../db/client.js';
import type { Actor } from '../../http/context.js';
import { defineRoute, moduleRouter } from '../../http/route.js';
import { registerSocketHandler, type SocketData } from '../../sockets/index.js';
import * as conversations from './conversations.service.js';

export const conversationsRouter = moduleRouter(express, '/conversations');
export const messagesRouter = moduleRouter(express, '/messages');
export const blocksRouter = moduleRouter(express, '/blocks');

defineRoute(conversationsRouter, {
  method: 'get',
  path: '/',
  access: { kind: 'authenticated' },
  summary: 'Your conversations, most recent first, with unread counts and search.',
  query: conversationListQuery,
  handler: ({ actor, query }) => conversations.listConversations(actor, query),
});

defineRoute(conversationsRouter, {
  method: 'get',
  path: '/unread-count',
  access: { kind: 'authenticated' },
  summary: 'Total unread messages across your conversations.',
  handler: async ({ actor }) => ({ unread: await conversations.unreadMessageCount(actor) }),
});

defineRoute(conversationsRouter, {
  method: 'post',
  path: '/',
  access: { kind: 'authenticated' },
  summary:
    'Open (or reuse) a conversation with someone you have a proposal, invitation or contract with.',
  rateLimit: 'write',
  body: startConversationSchema,
  handler: ({ actor, body }) => conversations.startConversation(actor, body.userId, body.jobId),
});

defineRoute(conversationsRouter, {
  method: 'get',
  path: '/:id',
  access: { kind: 'authenticated' },
  summary: 'A conversation with a page of messages (participants only).',
  params: idParams,
  query: cursorQuery,
  handler: ({ actor, params, query }) =>
    conversations.getConversation(actor, params.id, query.cursor, query.limit),
});

defineRoute(conversationsRouter, {
  method: 'post',
  path: '/:id/messages',
  access: { kind: 'authenticated' },
  summary: 'Send a message. Persisted before acknowledgement; idempotent via clientMessageId.',
  rateLimit: 'message',
  params: idParams,
  body: sendMessageSchema,
  status: 201,
  handler: ({ actor, params, body }) => conversations.sendMessage(actor, params.id, body),
});

defineRoute(conversationsRouter, {
  method: 'post',
  path: '/:id/read',
  access: { kind: 'authenticated' },
  summary: 'Mark messages read up to a message (read receipt).',
  params: idParams,
  body: z.strictObject({ messageId: idSchema }),
  status: 204,
  handler: ({ actor, params, body }) => conversations.markRead(actor, params.id, body.messageId),
});

defineRoute(messagesRouter, {
  method: 'patch',
  path: '/:id',
  access: { kind: 'authenticated' },
  summary: 'Edit your own message within 15 minutes.',
  rateLimit: 'write',
  params: idParams,
  body: editMessageSchema,
  handler: ({ actor, params, body }) => conversations.editMessage(actor, params.id, body.body),
});

defineRoute(messagesRouter, {
  method: 'delete',
  path: '/:id',
  access: { kind: 'authenticated' },
  summary: 'Delete your own message.',
  rateLimit: 'write',
  params: idParams,
  status: 204,
  handler: ({ actor, params }) => conversations.deleteMessage(actor, params.id),
});

defineRoute(blocksRouter, {
  method: 'put',
  path: '/:id',
  access: { kind: 'authenticated' },
  summary: 'Block a user from messaging you or applying to your jobs.',
  rateLimit: 'write',
  params: idParams,
  status: 204,
  handler: ({ actor, params }) => conversations.blockUser(actor, params.id),
});

defineRoute(blocksRouter, {
  method: 'delete',
  path: '/:id',
  access: { kind: 'authenticated' },
  summary: 'Unblock a user.',
  rateLimit: 'write',
  params: idParams,
  status: 204,
  handler: ({ actor, params }) => conversations.unblockUser(actor, params.id),
});

/** Minimal actor for socket events, re-read from the database (status already checked). */
async function socketActor(socket: Socket): Promise<Actor> {
  const { userId } = socket.data as SocketData;
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { name: true, email: true, emailVerified: true, twoFactorEnabled: true },
  });
  return {
    userId,
    sessionId: '',
    sessionCreatedAt: new Date(),
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    status: 'ACTIVE',
    twoFactorEnabled: user.twoFactorEnabled,
    activeWorkspace: null,
    isClient: false,
    isFreelancer: false,
  };
}

// Socket events validate payloads with the same strict schemas and re-check membership.
registerSocketHandler('conversation:typing', async (socket, payload) => {
  const { conversationId } = socketTypingSchema.parse(payload);
  await conversations.relayTyping(await socketActor(socket), conversationId);
});

registerSocketHandler('conversation:read', async (socket, payload) => {
  const { conversationId, messageId } = socketReadSchema.parse(payload);
  await conversations.markRead(await socketActor(socket), conversationId, messageId);
});
