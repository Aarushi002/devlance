import express from 'express';
import { env } from '../../config/env.js';
import { prisma } from '../../db/client.js';
import { defineRoute, moduleRouter } from '../../http/route.js';
import { escapeHtml } from '../../services/email.js';
import { publicJobWhere } from '../jobs/jobs.dto.js';

export const sitemapRouter = moduleRouter(express, '/sitemap.xml');

const STATIC_PATHS = [
  '/',
  '/jobs',
  '/freelancers',
  '/categories',
  '/how-it-works',
  '/about',
  '/contact',
  '/help',
  '/trust-and-safety',
  '/legal/terms',
  '/legal/privacy',
  '/legal/community-guidelines',
];
const MAX_URLS = 45_000;

/** Public, indexable URLs only. Closed jobs stay listed (they render a "no longer open" state). */
defineRoute(sitemapRouter, {
  method: 'get',
  path: '/',
  access: { kind: 'public' },
  summary: 'XML sitemap of public pages, jobs and freelancer profiles.',
  rateLimit: 'search',
  handler: async ({ res }) => {
    const [jobs, freelancers] = await Promise.all([
      prisma.job.findMany({
        where: publicJobWhere(),
        select: { id: true, updatedAt: true },
        orderBy: { publishedAt: 'desc' },
        take: MAX_URLS / 2,
      }),
      prisma.freelancerProfile.findMany({
        where: {
          visibility: 'PUBLIC',
          user: { status: 'ACTIVE', emailVerified: true },
          headline: { not: '' },
        },
        select: { userId: true, updatedAt: true },
        take: MAX_URLS / 2,
      }),
    ]);
    const url = (path: string, lastmod?: Date) =>
      `<url><loc>${escapeHtml(new URL(path, env.WEB_ORIGIN).toString())}</loc>${lastmod ? `<lastmod>${lastmod.toISOString()}</lastmod>` : ''}</url>`;
    const body = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...STATIC_PATHS.map((p) => url(p)),
      ...jobs.map((j) => url(`/jobs/${j.id}`, j.updatedAt)),
      ...freelancers.map((f) => url(`/freelancers/${f.userId}`, f.updatedAt)),
      '</urlset>',
    ].join('');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('application/xml').send(body);
  },
});
