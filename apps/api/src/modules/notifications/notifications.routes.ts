import express from 'express';
import {
  cursorQuery,
  idParams,
  notificationPreferencesSchema,
  notificationTypeValues,
  type NotificationType,
} from '@devlance/shared';
import { z } from 'zod';
import { prisma } from '../../db/client.js';
import { withUserContext } from '../../db/context.js';
import { errors } from '../../http/errors.js';
import { defineRoute, moduleRouter } from '../../http/route.js';
import { emitToUser } from '../../sockets/index.js';

export const notificationsRouter = moduleRouter(express, '/notifications');
export const notificationPrefsRouter = moduleRouter(express, '/me');

/** Security notifications are always emailed; users cannot switch them off. */
const MANDATORY_EMAIL_TYPES: NotificationType[] = ['SECURITY_ALERT'];

defineRoute(notificationsRouter, {
  method: 'get',
  path: '/',
  access: { kind: 'authenticated' },
  summary: 'Your notifications, newest first (cursor pagination).',
  query: cursorQuery.extend({ unread: z.enum(['true', 'false']).optional() }),
  handler: ({ actor, query }) =>
    withUserContext(actor.userId, async (tx) => {
      const rows = await tx.notification.findMany({
        where: { userId: actor.userId, ...(query.unread === 'true' ? { readAt: null } : {}) },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
        select: {
          id: true,
          type: true,
          title: true,
          body: true,
          link: true,
          readAt: true,
          createdAt: true,
        },
      });
      const unread = await tx.notification.count({ where: { userId: actor.userId, readAt: null } });
      const items = rows.slice(0, query.limit);
      return {
        items,
        nextCursor: rows.length > query.limit ? (items[items.length - 1]?.id ?? null) : null,
        unread,
      };
    }),
});

defineRoute(notificationsRouter, {
  method: 'post',
  path: '/read-all',
  access: { kind: 'authenticated' },
  summary: 'Mark all your notifications as read.',
  status: 204,
  handler: async ({ actor }) => {
    await withUserContext(actor.userId, (tx) =>
      tx.notification.updateMany({
        where: { userId: actor.userId, readAt: null },
        data: { readAt: new Date() },
      }),
    );
    emitToUser(actor.userId, 'notification:count', { unread: 0 });
  },
});

defineRoute(notificationsRouter, {
  method: 'post',
  path: '/:id/read',
  access: { kind: 'authenticated' },
  summary: 'Mark one of your notifications as read.',
  params: idParams,
  status: 204,
  handler: async ({ actor, params }) => {
    const unread = await withUserContext(actor.userId, async (tx) => {
      const result = await tx.notification.updateMany({
        where: { id: params.id, userId: actor.userId },
        data: { readAt: new Date() },
      });
      if (result.count === 0) throw errors.notFound('notification');
      return tx.notification.count({ where: { userId: actor.userId, readAt: null } });
    });
    emitToUser(actor.userId, 'notification:count', { unread });
  },
});

defineRoute(notificationPrefsRouter, {
  method: 'get',
  path: '/notification-preferences',
  access: { kind: 'authenticated' },
  summary: 'Email preferences per notification type.',
  handler: async ({ actor }) => {
    const rows = await prisma.notificationPreference.findMany({ where: { userId: actor.userId } });
    const byType = new Map(rows.map((r) => [r.type, r.emailEnabled]));
    return notificationTypeValues.map((type) => ({
      type,
      emailEnabled: MANDATORY_EMAIL_TYPES.includes(type) ? true : (byType.get(type) ?? true),
      locked: MANDATORY_EMAIL_TYPES.includes(type),
    }));
  },
});

defineRoute(notificationPrefsRouter, {
  method: 'put',
  path: '/notification-preferences',
  access: { kind: 'authenticated' },
  summary: 'Update email preferences (security alerts cannot be disabled).',
  rateLimit: 'write',
  body: notificationPreferencesSchema,
  status: 204,
  handler: async ({ actor, body }) => {
    await prisma.$transaction(
      body.preferences
        .filter((p) => !MANDATORY_EMAIL_TYPES.includes(p.type))
        .map((p) =>
          prisma.notificationPreference.upsert({
            where: { userId_type: { userId: actor.userId, type: p.type } },
            create: { userId: actor.userId, type: p.type, emailEnabled: p.emailEnabled },
            update: { emailEnabled: p.emailEnabled },
          }),
        ),
    );
  },
});
