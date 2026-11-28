import express from 'express';
import { capabilityParams, setWorkspaceSchema, updateAccountSchema } from '@devlance/shared';
import { requestMeta } from '../../http/context.js';
import { defineRoute, moduleRouter } from '../../http/route.js';
import * as users from './users.service.js';

export const meRouter = moduleRouter(express, '/me');

defineRoute(meRouter, {
  method: 'get',
  path: '/',
  access: { kind: 'authenticated', allowUnverified: true },
  summary: 'Current account, capabilities, staff permissions and onboarding checklist.',
  handler: ({ actor }) => users.getAccount(actor),
});

defineRoute(meRouter, {
  method: 'patch',
  path: '/',
  access: { kind: 'authenticated', allowUnverified: true },
  summary: 'Update account display name.',
  rateLimit: 'write',
  body: updateAccountSchema,
  status: 204,
  handler: ({ actor, body }) => users.updateAccount(actor, body),
});

defineRoute(meRouter, {
  method: 'post',
  path: '/capabilities/:capability',
  access: { kind: 'authenticated', allowUnverified: true },
  summary: 'Activate the client or freelancer workspace for this account.',
  rateLimit: 'write',
  params: capabilityParams,
  handler: ({ actor, params }) => users.activateCapability(actor, params.capability),
});

defineRoute(meRouter, {
  method: 'put',
  path: '/workspace',
  access: { kind: 'authenticated', allowUnverified: true },
  summary: 'Switch the active workspace (UI preference only; grants nothing).',
  body: setWorkspaceSchema,
  handler: ({ actor, body }) => users.setWorkspace(actor, body.workspace),
});

defineRoute(meRouter, {
  method: 'delete',
  path: '/',
  access: { kind: 'authenticated', allowUnverified: true, fresh: true },
  summary: 'Request account deletion (30-day grace period, sessions revoked immediately).',
  rateLimit: 'sensitive',
  status: 204,
  handler: ({ actor, req }) => users.requestDeletion(actor, requestMeta(req)),
});

defineRoute(meRouter, {
  method: 'get',
  path: '/export',
  access: { kind: 'authenticated', allowUnverified: true, fresh: true },
  summary: 'Download a copy of your personal data.',
  rateLimit: 'export',
  handler: ({ actor }) => users.exportData(actor),
});

defineRoute(meRouter, {
  method: 'get',
  path: '/security-events',
  access: { kind: 'authenticated', allowUnverified: true },
  summary: 'Recent sign-in and security activity for your account.',
  handler: ({ actor }) => users.listOwnSecurityEvents(actor),
});
