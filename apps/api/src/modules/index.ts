import express from 'express';
import { adminRouter } from './admin/admin.routes.js';
import { contractsRouter } from './contracts/contracts.routes.js';
import {
  blocksRouter,
  conversationsRouter,
  messagesRouter,
} from './conversations/conversations.routes.js';
import { filesRouter, uploadsRouter } from './files/files.routes.js';
import { healthRouter } from './health/health.routes.js';
import { invitationsRouter, jobsRouter, myJobsRouter } from './jobs/jobs.routes.js';
import {
  notificationPrefsRouter,
  notificationsRouter,
} from './notifications/notifications.routes.js';
import { portfolioRouter } from './portfolio/portfolio.routes.js';
import { clientsRouter, freelancersRouter, myProfileRouter } from './profiles/profiles.routes.js';
import {
  jobProposalsRouter,
  myProposalsRouter,
  proposalsRouter,
} from './proposals/proposals.routes.js';
import { contactRouter, reportsRouter } from './reports/reports.routes.js';
import { sitemapRouter } from './sitemap/sitemap.routes.js';
import { taxonomyRouter } from './taxonomy/taxonomy.routes.js';
import { meRouter } from './users/users.routes.js';

/**
 * Every module router is mounted here; the route-coverage test walks this list. Order matters
 * only where two routers share a mount path (/me, /jobs): their paths never overlap.
 */
export const moduleRouters = [
  healthRouter,
  meRouter,
  myProfileRouter,
  myJobsRouter,
  myProposalsRouter,
  notificationPrefsRouter,
  portfolioRouter,
  taxonomyRouter,
  freelancersRouter,
  clientsRouter,
  jobsRouter,
  jobProposalsRouter,
  invitationsRouter,
  proposalsRouter,
  contractsRouter,
  conversationsRouter,
  messagesRouter,
  blocksRouter,
  notificationsRouter,
  uploadsRouter,
  filesRouter,
  reportsRouter,
  contactRouter,
  sitemapRouter,
  adminRouter,
];

export const apiRouter = express.Router();
for (const router of moduleRouters) {
  apiRouter.use(router.mountPath, router);
}
