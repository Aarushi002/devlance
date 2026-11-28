import express from 'express';
import { z } from 'zod';
import {
  awardSchema,
  idParams,
  idSchema,
  proposalListQuery,
  proposalSchema,
} from '@devlance/shared';
import { requestMeta } from '../../http/context.js';
import { defineRoute, moduleRouter } from '../../http/route.js';
import * as proposals from './proposals.service.js';

export const proposalsRouter = moduleRouter(express, '/proposals');
export const jobProposalsRouter = moduleRouter(express, '/jobs');
export const myProposalsRouter = moduleRouter(express, '/me');

defineRoute(jobProposalsRouter, {
  method: 'post',
  path: '/:id/proposals',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Submit a proposal to a published job (eligibility, daily limit and duplicate checks).',
  rateLimit: ['write', 'proposalBurst'],
  params: idParams,
  body: proposalSchema,
  status: 201,
  handler: ({ actor, params, body, req }) =>
    proposals.submitProposal(actor, params.id, body, requestMeta(req)),
});

defineRoute(jobProposalsRouter, {
  method: 'get',
  path: '/:id/proposals',
  access: { kind: 'capability', capability: 'client' },
  summary: 'Proposals received for a job you own.',
  params: idParams,
  query: proposalListQuery,
  handler: ({ actor, params, query }) =>
    proposals.listJobProposals(actor, params.id, query.status, query.page, query.pageSize),
});

defineRoute(myProposalsRouter, {
  method: 'get',
  path: '/proposals',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Proposals you submitted.',
  query: proposalListQuery,
  handler: ({ actor, query }) =>
    proposals.listMyProposals(actor, query.status, query.page, query.pageSize),
});

defineRoute(proposalsRouter, {
  method: 'get',
  path: '/:id',
  access: { kind: 'authenticated' },
  summary: 'A proposal (visible to its author and the job owner only).',
  params: idParams,
  handler: ({ actor, params }) => proposals.getProposal(actor, params.id),
});

defineRoute(proposalsRouter, {
  method: 'put',
  path: '/:id',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Edit your proposal while it is still unreviewed.',
  rateLimit: 'write',
  params: idParams,
  body: proposalSchema,
  handler: ({ actor, params, body }) => proposals.updateProposal(actor, params.id, body),
});

defineRoute(proposalsRouter, {
  method: 'post',
  path: '/:id/award',
  access: { kind: 'capability', capability: 'client' },
  summary: 'Award the job to this proposal: creates a contract offer atomically.',
  rateLimit: ['write', 'award'],
  params: idParams,
  body: awardSchema,
  status: 201,
  handler: ({ actor, params, body }) => proposals.awardProposal(actor, params.id, body),
});

defineRoute(proposalsRouter, {
  method: 'post',
  path: '/:id/status/:action',
  access: { kind: 'authenticated' },
  summary: 'Withdraw (author) or shortlist/reject (job owner) a proposal.',
  rateLimit: 'write',
  params: z.strictObject({ id: idSchema, action: z.enum(['withdraw', 'shortlist', 'reject']) }),
  handler: ({ actor, params }) => proposals.changeProposalStatus(actor, params.id, params.action),
});
