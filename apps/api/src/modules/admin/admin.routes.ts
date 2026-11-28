import express from 'express';
import { z } from 'zod';
import {
  adminReasonSchema,
  adminReportQuery,
  adminResolveReportSchema,
  adminUserQuery,
  assignStaffRoleSchema,
  auditQuery,
  idParams,
  idSchema,
  paginationQuery,
  skillItemSchema,
  staffRoleSchema,
  StaffPermission as P,
  taxonomyItemSchema,
  updateSettingSchema,
} from '@devlance/shared';
import { requestMeta } from '../../http/context.js';
import { defineRoute, moduleRouter } from '../../http/route.js';
import * as admin from './admin.service.js';

/**
 * Administrative API. Every route requires a specific staff permission, enabled TOTP and a
 * session under 12 hours old (see authorize()). Destructive routes additionally require a
 * session under 10 minutes old (`fresh`) and a written reason that is stored in the audit log.
 * There is deliberately no endpoint that executes SQL, shell commands or arbitrary code.
 */
export const adminRouter = moduleRouter(express, '/admin');
const staff = (permission: (typeof P)[keyof typeof P], fresh = false) => ({
  kind: 'staff' as const,
  permission,
  fresh,
});

defineRoute(adminRouter, {
  method: 'get',
  path: '/overview',
  access: staff(P.METRICS_READ),
  summary: 'Platform metrics and system health.',
  rateLimit: 'admin',
  handler: ({ actor }) => admin.overview(actor),
});

defineRoute(adminRouter, {
  method: 'get',
  path: '/users',
  access: staff(P.USERS_READ),
  summary: 'Search and filter user accounts.',
  rateLimit: 'admin',
  query: adminUserQuery,
  handler: ({ query }) => admin.listUsers(query),
});

defineRoute(adminRouter, {
  method: 'get',
  path: '/users/:id',
  access: staff(P.USERS_READ),
  summary: 'Account detail (no private messages, proposals or files).',
  rateLimit: 'admin',
  params: idParams,
  handler: ({ actor, params }) => admin.getUser(actor, params.id),
});

defineRoute(adminRouter, {
  method: 'post',
  path: '/users/:id/:action',
  access: staff(P.USERS_SUSPEND, true),
  summary: 'Suspend or reactivate an account (reason required, sessions revoked on suspension).',
  rateLimit: 'admin',
  params: z.strictObject({ id: idSchema, action: z.enum(['suspend', 'reactivate']) }),
  body: adminReasonSchema,
  handler: ({ actor, params, body, req }) =>
    admin.setUserStatus(actor, params.id, params.action, body.reason, requestMeta(req)),
});

defineRoute(adminRouter, {
  method: 'get',
  path: '/jobs',
  access: staff(P.JOBS_MODERATE),
  summary: 'Jobs for moderation (filter by state or open reports).',
  rateLimit: 'admin',
  query: paginationQuery.extend({
    q: z.string().trim().max(200).optional(),
    moderation: z.enum(['ACTIVE', 'REMOVED']).optional(),
    reported: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
  }),
  handler: ({ query }) => admin.listJobsForModeration(query),
});

defineRoute(adminRouter, {
  method: 'post',
  path: '/jobs/:id/:action',
  access: staff(P.JOBS_MODERATE, true),
  summary: 'Remove or restore a job listing (reason required).',
  rateLimit: 'admin',
  params: z.strictObject({ id: idSchema, action: z.enum(['remove', 'restore']) }),
  body: adminReasonSchema,
  handler: ({ actor, params, body, req }) =>
    admin.moderateJob(actor, params.id, params.action, body.reason, requestMeta(req)),
});

defineRoute(adminRouter, {
  method: 'get',
  path: '/reviews',
  access: staff(P.REVIEWS_MODERATE),
  summary: 'Published reviews for moderation.',
  rateLimit: 'admin',
  query: paginationQuery.extend({ moderation: z.enum(['ACTIVE', 'REMOVED']).optional() }),
  handler: ({ query }) => admin.listReviewsForModeration(query),
});

defineRoute(adminRouter, {
  method: 'post',
  path: '/reviews/:id/:action',
  access: staff(P.REVIEWS_MODERATE, true),
  summary: 'Hide or restore a review (reason required).',
  rateLimit: 'admin',
  params: z.strictObject({ id: idSchema, action: z.enum(['hide', 'restore']) }),
  body: adminReasonSchema,
  handler: ({ actor, params, body, req }) =>
    admin.moderateReview(actor, params.id, params.action, body.reason, requestMeta(req)),
});

defineRoute(adminRouter, {
  method: 'get',
  path: '/reports',
  access: staff(P.REPORTS_READ),
  summary: 'Moderation queue ordered by due date.',
  rateLimit: 'admin',
  query: adminReportQuery,
  handler: ({ query }) => admin.listReports(query),
});

defineRoute(adminRouter, {
  method: 'get',
  path: '/reports/:id',
  access: staff(P.REPORTS_READ),
  summary: 'Report detail including the evidence snapshot captured at report time.',
  rateLimit: 'admin',
  params: idParams,
  handler: ({ params }) => admin.getReport(params.id),
});

defineRoute(adminRouter, {
  method: 'patch',
  path: '/reports/:id',
  access: staff(P.REPORTS_MANAGE),
  summary: 'Move a report to review, or resolve it as actioned/dismissed.',
  rateLimit: 'admin',
  params: idParams,
  body: adminResolveReportSchema,
  handler: ({ actor, params, body, req }) =>
    admin.resolveReport(actor, params.id, body, requestMeta(req)),
});

defineRoute(adminRouter, {
  method: 'get',
  path: '/taxonomy',
  access: staff(P.TAXONOMY_MANAGE),
  summary: 'All categories and skills including inactive ones.',
  rateLimit: 'admin',
  handler: () => admin.listTaxonomy(),
});

defineRoute(adminRouter, {
  method: 'post',
  path: '/categories',
  access: staff(P.TAXONOMY_MANAGE),
  summary: 'Create a service category.',
  rateLimit: 'admin',
  body: taxonomyItemSchema,
  status: 201,
  handler: ({ actor, body, req }) => admin.saveCategory(actor, null, body, requestMeta(req)),
});

defineRoute(adminRouter, {
  method: 'put',
  path: '/categories/:id',
  access: staff(P.TAXONOMY_MANAGE),
  summary: 'Edit or deactivate a service category.',
  rateLimit: 'admin',
  params: idParams,
  body: taxonomyItemSchema,
  handler: ({ actor, params, body, req }) =>
    admin.saveCategory(actor, params.id, body, requestMeta(req)),
});

defineRoute(adminRouter, {
  method: 'post',
  path: '/skills',
  access: staff(P.TAXONOMY_MANAGE),
  summary: 'Create a skill.',
  rateLimit: 'admin',
  body: skillItemSchema,
  status: 201,
  handler: ({ actor, body, req }) => admin.saveSkill(actor, null, body, requestMeta(req)),
});

defineRoute(adminRouter, {
  method: 'put',
  path: '/skills/:id',
  access: staff(P.TAXONOMY_MANAGE),
  summary: 'Edit or deactivate a skill.',
  rateLimit: 'admin',
  params: idParams,
  body: skillItemSchema,
  handler: ({ actor, params, body, req }) =>
    admin.saveSkill(actor, params.id, body, requestMeta(req)),
});

defineRoute(adminRouter, {
  method: 'get',
  path: '/audit-logs',
  access: staff(P.AUDIT_READ),
  summary: 'Administrative audit trail.',
  rateLimit: 'admin',
  query: auditQuery,
  handler: ({ query }) => admin.listAuditLogs(query),
});

defineRoute(adminRouter, {
  method: 'get',
  path: '/audit-logs/verify',
  access: staff(P.AUDIT_READ),
  summary: 'Recompute the audit hash chain and report the first broken entry, if any.',
  rateLimit: 'admin',
  handler: () => admin.verifyAudit(),
});

defineRoute(adminRouter, {
  method: 'get',
  path: '/security-events',
  access: staff(P.SECURITY_READ),
  summary: 'Security events with a 24-hour summary by type.',
  rateLimit: 'admin',
  query: paginationQuery.extend({
    type: z.string().max(60).optional(),
    userId: idSchema.optional(),
  }),
  handler: ({ query }) => admin.listSecurityEvents(query),
});

defineRoute(adminRouter, {
  method: 'get',
  path: '/settings',
  access: staff(P.SETTINGS_MANAGE),
  summary: 'Current platform settings.',
  rateLimit: 'admin',
  handler: () => admin.listSettings(),
});

defineRoute(adminRouter, {
  method: 'put',
  path: '/settings/:key',
  access: staff(P.SETTINGS_MANAGE, true),
  summary: 'Change a platform setting (validated, audited).',
  rateLimit: 'admin',
  params: z.strictObject({ key: z.string().max(80) }),
  body: updateSettingSchema,
  handler: ({ actor, params, body, req }) =>
    admin.updateSetting(actor, params.key, body.value, body.reason, requestMeta(req)),
});

defineRoute(adminRouter, {
  method: 'get',
  path: '/staff-roles',
  access: staff(P.ADMINS_MANAGE),
  summary: 'Staff roles, their permissions and holders.',
  rateLimit: 'admin',
  handler: () => admin.listStaffRoles(),
});

defineRoute(adminRouter, {
  method: 'post',
  path: '/staff-roles',
  access: staff(P.ADMINS_MANAGE, true),
  summary: 'Create a limited staff role.',
  rateLimit: 'admin',
  body: staffRoleSchema,
  status: 201,
  handler: ({ actor, body, req }) => admin.saveStaffRole(actor, null, body, requestMeta(req)),
});

defineRoute(adminRouter, {
  method: 'put',
  path: '/staff-roles/:id',
  access: staff(P.ADMINS_MANAGE, true),
  summary: 'Edit a staff role (built-in roles are read-only).',
  rateLimit: 'admin',
  params: idParams,
  body: staffRoleSchema,
  handler: ({ actor, params, body, req }) =>
    admin.saveStaffRole(actor, params.id, body, requestMeta(req)),
});

defineRoute(adminRouter, {
  method: 'post',
  path: '/staff-assignments',
  access: staff(P.ADMINS_MANAGE, true),
  summary: 'Grant a staff role to a verified, active user.',
  rateLimit: 'admin',
  body: assignStaffRoleSchema,
  status: 204,
  handler: ({ actor, body, req }) =>
    admin.assignStaffRole(actor, body.userId, body.roleId, body.reason, requestMeta(req)),
});

defineRoute(adminRouter, {
  method: 'delete',
  path: '/staff-assignments/:userId/:roleId',
  access: staff(P.ADMINS_MANAGE, true),
  summary: 'Revoke a staff role (the last super administrator cannot be removed).',
  rateLimit: 'admin',
  params: z.strictObject({ userId: idSchema, roleId: idSchema }),
  body: adminReasonSchema,
  status: 204,
  handler: ({ actor, params, body, req }) =>
    admin.revokeStaffRole(actor, params.userId, params.roleId, body.reason, requestMeta(req)),
});

defineRoute(adminRouter, {
  method: 'get',
  path: '/contact-messages',
  access: staff(P.REPORTS_READ),
  summary: 'Messages sent through the public contact form.',
  rateLimit: 'admin',
  query: paginationQuery,
  handler: ({ query }) => admin.listContactMessages(query.page, query.pageSize),
});
