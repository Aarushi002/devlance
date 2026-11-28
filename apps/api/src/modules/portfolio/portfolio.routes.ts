import express from 'express';
import {
  idParams,
  portfolioOrderSchema,
  portfolioProjectSchema,
  type PortfolioProjectInput,
} from '@devlance/shared';
import { prisma } from '../../db/client.js';
import type { Actor } from '../../http/context.js';
import { errors } from '../../http/errors.js';
import { defineRoute, moduleRouter } from '../../http/route.js';
import { assertAttachableFiles } from '../files/files.service.js';

export const portfolioRouter = moduleRouter(express, '/me/portfolio');

const MAX_PROJECTS = 50;

async function listOwn(actor: Actor) {
  const projects = await prisma.portfolioProject.findMany({
    where: { userId: actor.userId },
    orderBy: { position: 'asc' },
    include: {
      attachments: {
        orderBy: { position: 'asc' },
        include: {
          file: { select: { id: true, originalName: true, detectedType: true, status: true } },
        },
      },
    },
  });
  return projects.map((p) => ({
    id: p.id,
    title: p.title,
    description: p.description,
    techStack: p.techStack,
    liveUrl: p.liveUrl,
    repoUrl: p.repoUrl,
    position: p.position,
    files: p.attachments.map((a) => ({
      id: a.file.id,
      name: a.file.originalName,
      type: a.file.detectedType,
      status: a.file.status,
      url: `/api/v1/files/${a.file.id}/download`,
    })),
  }));
}

async function save(actor: Actor, id: string | null, input: PortfolioProjectInput) {
  return prisma.$transaction(async (tx) => {
    await assertAttachableFiles(tx, actor.userId, input.fileIds, 'PORTFOLIO');
    const data = {
      title: input.title,
      description: input.description,
      techStack: input.techStack,
      liveUrl: input.liveUrl,
      repoUrl: input.repoUrl,
    };
    let projectId: string;
    if (id) {
      const updated = await tx.portfolioProject.updateMany({
        where: { id, userId: actor.userId },
        data,
      });
      if (updated.count === 0) throw errors.notFound('portfolio project');
      projectId = id;
    } else {
      const count = await tx.portfolioProject.count({ where: { userId: actor.userId } });
      if (count >= MAX_PROJECTS)
        throw errors.limitReached(`You can add up to ${MAX_PROJECTS} portfolio projects.`);
      projectId = (
        await tx.portfolioProject.create({
          data: { ...data, userId: actor.userId, position: count },
        })
      ).id;
    }
    await tx.portfolioAttachment.deleteMany({ where: { projectId } });
    if (input.fileIds.length) {
      await tx.portfolioAttachment.createMany({
        data: input.fileIds.map((fileId, position) => ({ projectId, fileId, position })),
      });
    }
    return { id: projectId };
  });
}

defineRoute(portfolioRouter, {
  method: 'get',
  path: '/',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Your portfolio projects in display order.',
  handler: ({ actor }) => listOwn(actor),
});

defineRoute(portfolioRouter, {
  method: 'post',
  path: '/',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Add a portfolio project.',
  rateLimit: 'write',
  body: portfolioProjectSchema,
  status: 201,
  handler: ({ actor, body }) => save(actor, null, body),
});

// Registered before "/:id" so the literal path is not captured as an id.
defineRoute(portfolioRouter, {
  method: 'put',
  path: '/order',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Reorder your portfolio (must list exactly your own project ids).',
  rateLimit: 'write',
  body: portfolioOrderSchema,
  status: 204,
  handler: async ({ actor, body }) => {
    const own = await prisma.portfolioProject.findMany({
      where: { userId: actor.userId },
      select: { id: true },
    });
    const ownIds = new Set(own.map((p) => p.id));
    if (body.projectIds.length !== ownIds.size || !body.projectIds.every((id) => ownIds.has(id))) {
      throw errors.validation([
        { path: 'projectIds', message: 'List each of your projects exactly once.' },
      ]);
    }
    await prisma.$transaction(
      body.projectIds.map((id, position) =>
        prisma.portfolioProject.updateMany({
          where: { id, userId: actor.userId },
          data: { position },
        }),
      ),
    );
  },
});

defineRoute(portfolioRouter, {
  method: 'put',
  path: '/:id',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Edit one of your portfolio projects.',
  rateLimit: 'write',
  params: idParams,
  body: portfolioProjectSchema,
  handler: ({ actor, params, body }) => save(actor, params.id, body),
});

defineRoute(portfolioRouter, {
  method: 'delete',
  path: '/:id',
  access: { kind: 'capability', capability: 'freelancer' },
  summary: 'Delete one of your portfolio projects.',
  rateLimit: 'write',
  params: idParams,
  status: 204,
  handler: async ({ actor, params }) => {
    const result = await prisma.portfolioProject.deleteMany({
      where: { id: params.id, userId: actor.userId },
    });
    if (result.count === 0) throw errors.notFound('portfolio project');
  },
});
