import express from 'express';
import { z } from 'zod';
import {
  certificationSchema,
  clientProfileSchema,
  educationSchema,
  experienceSchema,
  freelancerProfileSchema,
  freelancerSearchQuery,
  freelancerSkillsSchema,
  idParams,
  idSchema,
} from '@devlance/shared';
import { defineRoute, moduleRouter } from '../../http/route.js';
import * as profiles from './profiles.service.js';

export const freelancersRouter = moduleRouter(express, '/freelancers');
export const clientsRouter = moduleRouter(express, '/clients');
export const myProfileRouter = moduleRouter(express, '/me');

defineRoute(freelancersRouter, {
  method: 'get',
  path: '/',
  access: { kind: 'public' },
  summary: 'Search visible freelancer profiles.',
  rateLimit: 'search',
  query: freelancerSearchQuery,
  handler: ({ actor, query }) => profiles.searchFreelancers(actor, query),
});

defineRoute(freelancersRouter, {
  method: 'get',
  path: '/:id',
  access: { kind: 'public' },
  summary: 'Public freelancer profile (respects visibility settings).',
  rateLimit: 'search',
  params: idParams,
  handler: ({ actor, params }) => profiles.getPublicFreelancer(actor, params.id),
});

defineRoute(clientsRouter, {
  method: 'get',
  path: '/:id',
  access: { kind: 'public' },
  summary: 'Public client summary shown on job pages.',
  rateLimit: 'search',
  params: idParams,
  handler: ({ params }) => profiles.getPublicClient(params.id),
});

defineRoute(myProfileRouter, {
  method: 'get',
  path: '/freelancer-profile',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Your freelancer profile with completion checklist.',
  handler: ({ actor }) => profiles.getOwnFreelancerProfile(actor),
});

defineRoute(myProfileRouter, {
  method: 'put',
  path: '/freelancer-profile',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Update your freelancer profile.',
  rateLimit: 'write',
  body: freelancerProfileSchema,
  status: 204,
  handler: ({ actor, body }) => profiles.updateFreelancerProfile(actor, body),
});

defineRoute(myProfileRouter, {
  method: 'put',
  path: '/freelancer-profile/skills',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Replace your list of technical skills.',
  rateLimit: 'write',
  body: freelancerSkillsSchema,
  status: 204,
  handler: ({ actor, body }) => profiles.setFreelancerSkills(actor, body),
});

defineRoute(myProfileRouter, {
  method: 'put',
  path: '/avatar',
  access: { kind: 'authenticated' },
  summary: 'Set or clear your profile photo (a CLEAN avatar upload you own).',
  rateLimit: 'write',
  body: z.strictObject({ fileId: idSchema.nullable() }),
  status: 204,
  handler: ({ actor, body }) => profiles.setAvatar(actor, body.fileId),
});

const sections = [
  { kind: 'experience', path: 'experiences', schema: experienceSchema },
  { kind: 'education', path: 'educations', schema: educationSchema },
  { kind: 'certification', path: 'certifications', schema: certificationSchema },
] as const;

for (const section of sections) {
  defineRoute(myProfileRouter, {
    method: 'post',
    path: `/freelancer-profile/${section.path}`,
    access: { kind: 'capability', capability: 'freelancer' },
    summary: `Add a ${section.kind} entry.`,
    rateLimit: 'write',
    body: section.schema,
    status: 201,
    handler: ({ actor, body }) => profiles.upsertSection(actor, section.kind, null, body),
  });
  defineRoute(myProfileRouter, {
    method: 'put',
    path: `/freelancer-profile/${section.path}/:id`,
    access: { kind: 'capability', capability: 'freelancer' },
    summary: `Edit one of your ${section.kind} entries.`,
    rateLimit: 'write',
    params: idParams,
    body: section.schema,
    handler: ({ actor, params, body }) =>
      profiles.upsertSection(actor, section.kind, params.id, body),
  });
  defineRoute(myProfileRouter, {
    method: 'delete',
    path: `/freelancer-profile/${section.path}/:id`,
    access: { kind: 'capability', capability: 'freelancer' },
    summary: `Delete one of your ${section.kind} entries.`,
    rateLimit: 'write',
    params: idParams,
    status: 204,
    handler: ({ actor, params }) => profiles.deleteSection(actor, section.kind, params.id),
  });
}

defineRoute(myProfileRouter, {
  method: 'get',
  path: '/client-profile',
  access: { kind: 'capability', capability: 'client' },
  summary: 'Your client profile.',
  handler: ({ actor }) => profiles.getOwnClientProfile(actor),
});

defineRoute(myProfileRouter, {
  method: 'put',
  path: '/client-profile',
  access: { kind: 'capability', capability: 'client' },
  summary: 'Update your client profile.',
  rateLimit: 'write',
  body: clientProfileSchema,
  status: 204,
  handler: ({ actor, body }) => profiles.updateClientProfile(actor, body),
});
