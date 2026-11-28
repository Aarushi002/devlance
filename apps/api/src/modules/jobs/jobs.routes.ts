import express from 'express';
import { z } from 'zod';
import {
  idParams,
  idSchema,
  invitationSchema,
  jobDraftSchema,
  jobSearchQuery,
  jobTransitionParams,
  myJobsQuery,
  paginationQuery,
} from '@devlance/shared';
import { defineRoute, moduleRouter } from '../../http/route.js';
import * as jobs from './jobs.service.js';

export const jobsRouter = moduleRouter(express, '/jobs');
export const myJobsRouter = moduleRouter(express, '/me');
export const invitationsRouter = moduleRouter(express, '/invitations');

defineRoute(jobsRouter, {
  method: 'get',
  path: '/',
  access: { kind: 'public' },
  summary: 'Search published public jobs (full-text, filters, sorting, pagination).',
  rateLimit: 'search',
  query: jobSearchQuery,
  handler: ({ actor, query }) => jobs.searchJobs({ actor }, query),
});

defineRoute(jobsRouter, {
  method: 'get',
  path: '/:id',
  access: { kind: 'public' },
  summary: 'Job detail. Drafts and invite-only jobs are visible only to the owner/invitees.',
  rateLimit: 'search',
  params: idParams,
  handler: ({ actor, params }) => jobs.getJob({ actor }, params.id),
});

defineRoute(jobsRouter, {
  method: 'post',
  path: '/',
  access: { kind: 'capability', capability: 'client' },
  summary: 'Create a job as a draft.',
  rateLimit: ['write', 'jobCreate'],
  body: jobDraftSchema,
  status: 201,
  handler: ({ actor, body }) => jobs.createJob(actor, body),
});

defineRoute(jobsRouter, {
  method: 'put',
  path: '/:id',
  access: { kind: 'capability', capability: 'client' },
  summary: 'Edit a job you own (draft, published or paused).',
  rateLimit: 'write',
  params: idParams,
  body: jobDraftSchema,
  handler: ({ actor, params, body }) => jobs.updateJob(actor, params.id, body),
});

defineRoute(jobsRouter, {
  method: 'delete',
  path: '/:id',
  access: { kind: 'capability', capability: 'client' },
  summary: 'Delete one of your drafts.',
  rateLimit: 'write',
  params: idParams,
  status: 204,
  handler: ({ actor, params }) => jobs.deleteDraft(actor, params.id),
});

defineRoute(jobsRouter, {
  method: 'post',
  path: '/:id/status/:action',
  access: { kind: 'capability', capability: 'client' },
  summary: 'Publish, pause, resume, close or cancel a job you own (state machine enforced).',
  rateLimit: 'write',
  params: jobTransitionParams,
  handler: ({ actor, params }) => jobs.transitionJob(actor, params.id, params.action),
});

defineRoute(jobsRouter, {
  method: 'get',
  path: '/:id/invitations',
  access: { kind: 'capability', capability: 'client' },
  summary: 'Invitations sent for a job you own.',
  params: idParams,
  handler: ({ actor, params }) => jobs.listJobInvitations(actor, params.id),
});

defineRoute(jobsRouter, {
  method: 'post',
  path: '/:id/invitations',
  access: { kind: 'capability', capability: 'client' },
  summary: 'Invite a freelancer to apply to a job you own.',
  rateLimit: ['write', 'invite'],
  params: idParams,
  body: invitationSchema,
  status: 201,
  handler: ({ actor, params, body }) =>
    jobs.inviteFreelancer(actor, params.id, body.freelancerId, body.message),
});

defineRoute(myJobsRouter, {
  method: 'get',
  path: '/jobs',
  access: { kind: 'capability', capability: 'client' },
  summary: 'Jobs you have posted, by status group.',
  query: myJobsQuery,
  handler: ({ actor, query }) => jobs.listMyJobs(actor, query),
});

defineRoute(myJobsRouter, {
  method: 'get',
  path: '/saved-jobs',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Jobs you saved.',
  query: paginationQuery,
  handler: ({ actor, query }) => jobs.listSavedJobs(actor, query.page, query.pageSize),
});

defineRoute(myJobsRouter, {
  method: 'put',
  path: '/saved-jobs/:jobId',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Save a public job.',
  rateLimit: 'write',
  params: z.strictObject({ jobId: idSchema }),
  status: 204,
  handler: ({ actor, params }) => jobs.saveJob(actor, params.jobId),
});

defineRoute(myJobsRouter, {
  method: 'delete',
  path: '/saved-jobs/:jobId',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Remove a saved job.',
  rateLimit: 'write',
  params: z.strictObject({ jobId: idSchema }),
  status: 204,
  handler: ({ actor, params }) => jobs.unsaveJob(actor, params.jobId),
});

defineRoute(myJobsRouter, {
  method: 'get',
  path: '/invitations',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Invitations you received.',
  handler: ({ actor }) => jobs.listMyInvitations(actor),
});

defineRoute(invitationsRouter, {
  method: 'post',
  path: '/:id/:response',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Accept or decline an invitation addressed to you.',
  rateLimit: 'write',
  params: z.strictObject({ id: idSchema, response: z.enum(['accept', 'decline']) }),
  handler: ({ actor, params }) => jobs.respondToInvitation(actor, params.id, params.response),
});
