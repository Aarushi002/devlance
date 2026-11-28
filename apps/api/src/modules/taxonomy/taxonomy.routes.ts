import express from 'express';
import { z } from 'zod';
import { prisma } from '../../db/client.js';
import { defineRoute, moduleRouter } from '../../http/route.js';

export const taxonomyRouter = moduleRouter(express, '/taxonomy');

defineRoute(taxonomyRouter, {
  method: 'get',
  path: '/categories',
  access: { kind: 'public' },
  summary: 'Active service categories with their active skills and open job counts.',
  rateLimit: 'search',
  handler: async ({ res }) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    const categories = await prisma.category.findMany({
      where: { active: true },
      orderBy: { sortOrder: 'asc' },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        skills: {
          where: { active: true },
          orderBy: { name: 'asc' },
          select: { id: true, slug: true, name: true },
        },
        _count: {
          select: {
            jobs: {
              where: { status: 'PUBLISHED', visibility: 'PUBLIC', moderationState: 'ACTIVE' },
            },
          },
        },
      },
    });
    return categories.map(({ _count, ...c }) => ({ ...c, openJobs: _count.jobs }));
  },
});

defineRoute(taxonomyRouter, {
  method: 'get',
  path: '/skills',
  access: { kind: 'public' },
  summary: 'Search active skills by name (for skill pickers).',
  rateLimit: 'search',
  query: z.strictObject({
    q: z.string().trim().max(60).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  }),
  handler: async ({ query }) =>
    prisma.skill.findMany({
      where: {
        active: true,
        ...(query.q ? { name: { contains: query.q, mode: 'insensitive' } } : {}),
      },
      orderBy: { name: 'asc' },
      take: query.limit,
      select: { id: true, slug: true, name: true, categoryId: true },
    }),
});
