import express from 'express';
import { prisma } from '../../db/client.js';
import { errors } from '../../http/errors.js';
import { defineRoute, moduleRouter } from '../../http/route.js';

export const healthRouter = moduleRouter(express, '/health');

defineRoute(healthRouter, {
  method: 'get',
  path: '/',
  access: { kind: 'public' },
  summary: 'Liveness: the process is up.',
  handler: async () => ({ status: 'ok' }),
});

defineRoute(healthRouter, {
  method: 'get',
  path: '/ready',
  access: { kind: 'public' },
  summary: 'Readiness: the database is reachable.',
  handler: async () => {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      throw errors.unavailable();
    }
    return { status: 'ready' };
  },
});
