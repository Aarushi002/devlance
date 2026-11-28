import express from 'express';
import { createUploadSchema, idParams } from '@devlance/shared';
import { defineRoute, moduleRouter } from '../../http/route.js';
import * as files from './files.service.js';

export const uploadsRouter = moduleRouter(express, '/uploads');
export const filesRouter = moduleRouter(express, '/files');

defineRoute(uploadsRouter, {
  method: 'post',
  path: '/',
  access: { kind: 'authenticated' },
  summary: 'Request a short-lived presigned URL to upload a file into quarantine.',
  rateLimit: 'upload',
  body: createUploadSchema,
  status: 201,
  handler: ({ actor, body }) => files.createUpload(actor, body),
});

defineRoute(uploadsRouter, {
  method: 'post',
  path: '/:id/complete',
  access: { kind: 'authenticated' },
  summary: 'Mark an upload finished; queues type verification and malware scanning.',
  rateLimit: 'upload',
  params: idParams,
  handler: ({ actor, params }) => files.completeUpload(actor, params.id),
});

defineRoute(uploadsRouter, {
  method: 'get',
  path: '/:id',
  access: { kind: 'authenticated' },
  summary: 'Status of one of your uploads (scanning, clean or rejected).',
  params: idParams,
  handler: ({ actor, params }) => files.getFileStatus(actor, params.id),
});

defineRoute(filesRouter, {
  method: 'get',
  path: '/:id/download',
  access: { kind: 'public' },
  summary: 'Redirect to a 60-second download link if you may access the file.',
  rateLimit: 'download',
  params: idParams,
  handler: async ({ actor, params, res }) => {
    const url = await files.authorizeDownload(actor, params.id);
    res.redirect(302, url);
  },
});
