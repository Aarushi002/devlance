import express from 'express';
import { contactSchema, createReportSchema } from '@devlance/shared';
import { prisma } from '../../db/client.js';
import { defineRoute, moduleRouter } from '../../http/route.js';
import * as reports from './reports.service.js';

export const reportsRouter = moduleRouter(express, '/reports');
export const contactRouter = moduleRouter(express, '/contact');

defineRoute(reportsRouter, {
  method: 'post',
  path: '/',
  access: { kind: 'authenticated' },
  summary: 'Report a user, job, proposal, message, review or file to moderators.',
  rateLimit: 'report',
  body: createReportSchema,
  status: 201,
  handler: ({ actor, body }) => reports.createReport(actor, body),
});

defineRoute(reportsRouter, {
  method: 'get',
  path: '/mine',
  access: { kind: 'authenticated' },
  summary: 'Status of reports you filed.',
  handler: ({ actor }) => reports.listOwnReports(actor),
});

defineRoute(contactRouter, {
  method: 'post',
  path: '/',
  access: { kind: 'public' },
  summary: 'Contact form (rate limited per IP).',
  rateLimit: 'contact',
  body: contactSchema,
  status: 204,
  handler: async ({ body, req }) => {
    await prisma.contactMessage.create({ data: { ...body, ip: req.ctx.ip } });
  },
});
