import express from 'express';
import { z } from 'zod';
import {
  contractListQuery,
  deliverableSchema,
  idParams,
  idSchema,
  milestoneSchema,
  reasonSchema,
  reviewDecisionSchema,
  reviewSchema,
} from '@devlance/shared';
import { defineRoute, moduleRouter } from '../../http/route.js';
import * as contracts from './contracts.service.js';

export const contractsRouter = moduleRouter(express, '/contracts');

defineRoute(contractsRouter, {
  method: 'get',
  path: '/',
  access: { kind: 'authenticated' },
  summary: 'Contracts you are a party to.',
  query: contractListQuery,
  handler: ({ actor, query }) =>
    contracts.listContracts(actor, query.status, query.page, query.pageSize),
});

defineRoute(contractsRouter, {
  method: 'get',
  path: '/:id',
  access: { kind: 'authenticated' },
  summary:
    'Contract detail with milestones, deliverables, timeline and review state (participants only).',
  params: idParams,
  handler: ({ actor, params }) => contracts.getContract(actor, params.id),
});

defineRoute(contractsRouter, {
  method: 'post',
  path: '/:id/accept',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Accept a contract offer made to you.',
  rateLimit: 'write',
  params: idParams,
  handler: ({ actor, params }) => contracts.acceptOffer(actor, params.id),
});

defineRoute(contractsRouter, {
  method: 'post',
  path: '/:id/decline',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Decline a contract offer made to you.',
  rateLimit: 'write',
  params: idParams,
  body: reasonSchema,
  handler: ({ actor, params, body }) =>
    contracts.declineOrWithdrawOffer(actor, params.id, 'decline', body.reason),
});

defineRoute(contractsRouter, {
  method: 'post',
  path: '/:id/withdraw-offer',
  access: { kind: 'capability', capability: 'client' },
  summary: 'Withdraw a contract offer you made that has not been accepted.',
  rateLimit: 'write',
  params: idParams,
  body: reasonSchema,
  handler: ({ actor, params, body }) =>
    contracts.declineOrWithdrawOffer(actor, params.id, 'withdrawOffer', body.reason),
});

defineRoute(contractsRouter, {
  method: 'post',
  path: '/:id/milestones',
  access: { kind: 'capability', capability: 'client' },
  summary: 'Add a milestone to a fixed-price contract you own.',
  rateLimit: 'write',
  params: idParams,
  body: milestoneSchema,
  status: 201,
  handler: ({ actor, params, body }) => contracts.addMilestone(actor, params.id, body),
});

defineRoute(contractsRouter, {
  method: 'post',
  path: '/:id/deliverables',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Submit work (optionally for a milestone) with scanned files.',
  rateLimit: 'write',
  params: idParams,
  body: deliverableSchema,
  status: 201,
  handler: ({ actor, params, body }) => contracts.submitDeliverable(actor, params.id, body),
});

defineRoute(contractsRouter, {
  method: 'post',
  path: '/:id/deliverables/:deliverableId/:decision',
  access: { kind: 'capability', capability: 'client' },
  summary: 'Approve a submitted deliverable or request a revision.',
  rateLimit: 'write',
  params: z.strictObject({
    id: idSchema,
    deliverableId: idSchema,
    decision: z.enum(['approve', 'request-revision']),
  }),
  body: reviewDecisionSchema,
  handler: ({ actor, params, body }) =>
    contracts.reviewDeliverable(
      actor,
      params.id,
      params.deliverableId,
      params.decision === 'approve' ? 'approve' : 'requestRevision',
      body.note,
    ),
});

defineRoute(contractsRouter, {
  method: 'post',
  path: '/:id/complete',
  access: { kind: 'capability', capability: 'client' },
  summary: 'Confirm completion of a contract you own.',
  rateLimit: 'write',
  params: idParams,
  handler: ({ actor, params }) => contracts.completeContract(actor, params.id),
});

defineRoute(contractsRouter, {
  method: 'post',
  path: '/:id/cancel',
  access: { kind: 'authenticated' },
  summary: 'Cancel an active contract you are a party to, with a reason.',
  rateLimit: 'write',
  params: idParams,
  body: reasonSchema,
  handler: ({ actor, params, body }) => contracts.cancelContract(actor, params.id, body.reason),
});

defineRoute(contractsRouter, {
  method: 'post',
  path: '/:id/reviews',
  access: { kind: 'authenticated' },
  summary: 'Leave your one review for a completed contract.',
  rateLimit: ['write', 'review'],
  params: idParams,
  body: reviewSchema,
  status: 201,
  handler: ({ actor, params, body }) => contracts.submitReview(actor, params.id, body),
});
