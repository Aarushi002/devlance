import { createHash, randomUUID } from 'node:crypto';
import { UPLOAD_LIMITS, type FilePurpose } from '@devlance/shared';
import { fileTypeFromBuffer } from 'file-type';
import { prisma, type Tx } from '../../db/client.js';
import { withUserContext } from '../../db/context.js';
import type { Actor } from '../../http/context.js';
import { env } from '../../config/env.js';
import { errors } from '../../http/errors.js';
import { enqueue } from '../../jobs/queue.js';
import { logger } from '../../lib/logger.js';
import { scanBuffer } from '../../services/clamav.js';
import { recordSecurityEvent, SecurityEventType } from '../../services/security-events.js';
import { getSetting } from '../../services/settings.js';
import * as storage from '../../services/storage.js';
import { canViewFreelancerProfile } from '../profiles/visibility.js';
import {
  isDeclaredTypeAllowed,
  matchDetectedType,
  sanitizeFileName,
  allowedTypes,
} from './file-policy.js';

/** False on free hosting without ClamAV: only raster images are accepted (file-policy.ts). */
const scanningEnabled = env.FILE_SCANNING === 'clamav';

/** Most uploads a single user may have waiting for upload/scan at once. */
const MAX_PENDING_PER_USER = 20;

export async function createUpload(
  actor: Actor,
  input: { purpose: FilePurpose; fileName: string; sizeBytes: number; contentType: string },
) {
  const fileName = sanitizeFileName(input.fileName);
  if (!isDeclaredTypeAllowed(input.purpose, fileName, scanningEnabled)) {
    const message = scanningEnabled
      ? 'This file type is not allowed here.'
      : 'Only PNG, JPEG and WebP images can be uploaded on this demo.';
    throw errors.validation([{ path: 'fileName', message }]);
  }
  if (input.sizeBytes > UPLOAD_LIMITS.maxBytes[input.purpose]) {
    throw errors.validation([{ path: 'sizeBytes', message: 'This file is too large.' }]);
  }
  if (input.purpose === 'PORTFOLIO' && !actor.isFreelancer)
    throw errors.capabilityRequired('freelancer');
  if (input.purpose === 'JOB_ATTACHMENT' && !actor.isClient)
    throw errors.capabilityRequired('client');
  if (
    (input.purpose === 'PROPOSAL_ATTACHMENT' || input.purpose === 'DELIVERABLE') &&
    !actor.isFreelancer
  ) {
    throw errors.capabilityRequired('freelancer');
  }

  const quota = await getSetting('uploads.userQuotaBytes');
  const [usage, pending] = await Promise.all([
    prisma.file.aggregate({
      where: { ownerId: actor.userId, status: { in: ['PENDING_UPLOAD', 'SCANNING', 'CLEAN'] } },
      _sum: { sizeBytes: true },
    }),
    prisma.file.count({
      where: { ownerId: actor.userId, status: { in: ['PENDING_UPLOAD', 'SCANNING'] } },
    }),
  ]);
  if (Number(usage._sum.sizeBytes ?? 0n) + input.sizeBytes > quota) {
    throw errors.limitReached(
      'You have reached your storage limit. Remove unused files and try again.',
    );
  }
  if (pending >= MAX_PENDING_PER_USER)
    throw errors.limitReached('Too many uploads in progress. Please wait.');

  // The declared content type is only used to sign the upload; the real type is detected later.
  const declaredType = /^[\w.+-]+\/[\w.+-]+$/.test(input.contentType)
    ? input.contentType
    : 'application/octet-stream';
  const id = randomUUID();
  const storageKey = `quarantine/${id}`;
  await prisma.file.create({
    data: {
      id,
      ownerId: actor.userId,
      purpose: input.purpose,
      storageKey,
      originalName: fileName,
      declaredType,
      sizeBytes: BigInt(input.sizeBytes),
    },
  });
  const uploadUrl = await storage.presignUpload(storageKey, declaredType, input.sizeBytes);
  return { fileId: id, uploadUrl, headers: { 'Content-Type': declaredType } };
}

export async function completeUpload(actor: Actor, fileId: string) {
  const file = await prisma.file.findFirst({ where: { id: fileId, ownerId: actor.userId } });
  if (!file) throw errors.notFound('file');
  if (file.status !== 'PENDING_UPLOAD') return { fileId, status: file.status };
  const head = await storage.headObject(file.storageKey);
  if (!head) throw errors.validation([{ path: 'fileId', message: 'The upload has not finished.' }]);
  if (BigInt(head.size) !== file.sizeBytes) {
    await rejectFile(file.id, file.storageKey, 'size mismatch', actor.userId);
    throw errors.validation([
      { path: 'fileId', message: 'The uploaded file did not match its declared size.' },
    ]);
  }
  await prisma.$transaction(async (tx) => {
    await tx.file.update({ where: { id: fileId }, data: { status: 'SCANNING' } });
    await enqueue('file.scan', { fileId }, { tx, singletonKey: fileId });
  });
  return { fileId, status: 'SCANNING' as const };
}

export async function getFileStatus(actor: Actor, fileId: string) {
  const file = await prisma.file.findFirst({
    where: { id: fileId, ownerId: actor.userId },
    select: {
      id: true,
      status: true,
      originalName: true,
      detectedType: true,
      sizeBytes: true,
      rejectReason: true,
    },
  });
  if (!file) throw errors.notFound('file');
  return { ...file, sizeBytes: file.sizeBytes.toString() };
}

async function rejectFile(fileId: string, key: string, reason: string, userId: string | null) {
  await prisma.file.update({
    where: { id: fileId },
    data: { status: 'REJECTED', rejectReason: reason.slice(0, 200), scannedAt: new Date() },
  });
  await storage
    .deleteObject(key)
    .catch((error: unknown) =>
      logger.warn({ err: error, fileId }, 'could not delete rejected object'),
    );
  await recordSecurityEvent({
    type: SecurityEventType.UPLOAD_REJECTED,
    userId,
    metadata: { fileId, reason: reason.slice(0, 100) },
  });
}

/** Worker job: verify the real type, scan for malware, then promote out of quarantine. */
export async function scanUploadedFile(fileId: string): Promise<void> {
  const file = await prisma.file.findUnique({ where: { id: fileId } });
  if (!file || file.status !== 'SCANNING') return; // idempotent on retry
  const maxBytes = UPLOAD_LIMITS.maxBytes[file.purpose as FilePurpose];
  const bytes = await storage.getObjectBytes(file.storageKey, maxBytes);
  if (bytes.length !== Number(file.sizeBytes))
    return rejectFile(file.id, file.storageKey, 'size mismatch', file.ownerId);

  const detected = await fileTypeFromBuffer(bytes);
  let mime = detected?.mime as string | undefined;
  if (!mime && isPlainUtf8Text(bytes)) mime = 'text/plain';
  const allowed = mime
    ? matchDetectedType(file.purpose as FilePurpose, file.originalName, mime, scanningEnabled)
    : null;
  if (!allowed) {
    return rejectFile(
      file.id,
      file.storageKey,
      `type not allowed (${mime ?? 'unknown'})`,
      file.ownerId,
    );
  }

  // Without a scanner only magic-byte-verified raster images reach this point (see above).
  if (scanningEnabled) {
    const scan = await scanBuffer(bytes);
    if (!scan.clean)
      return rejectFile(file.id, file.storageKey, `malware: ${scan.signature}`, file.ownerId);
  }

  const finalKey = `files/${file.id}`;
  await storage.copyObject(file.storageKey, finalKey);
  await prisma.file.update({
    where: { id: file.id },
    data: {
      status: 'CLEAN',
      storageKey: finalKey,
      detectedType: allowed.mime,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      scannedAt: new Date(),
    },
  });
  await storage.deleteObject(file.storageKey);
}

function isPlainUtf8Text(bytes: Buffer): boolean {
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

/**
 * Ensures every id refers to a CLEAN file owned by the user with the expected purpose. Used
 * whenever a file is attached to a job, proposal, deliverable, message or portfolio item, so a
 * user can never attach (and thereby expose) someone else's file.
 */
export async function assertAttachableFiles(
  tx: Tx,
  userId: string,
  fileIds: string[],
  purpose: FilePurpose,
): Promise<void> {
  if (fileIds.length === 0) return;
  const unique = [...new Set(fileIds)];
  const count = await tx.file.count({
    where: { id: { in: unique }, ownerId: userId, purpose, status: 'CLEAN' },
  });
  if (count !== unique.length) {
    throw errors.validation([
      { path: 'fileIds', message: 'One or more files are unavailable or still being checked.' },
    ]);
  }
}

/**
 * Authorizes a download by resolving the resource the file is attached to. Returns a short-lived
 * presigned URL. Files that are not CLEAN are never downloadable.
 */
export async function authorizeDownload(actor: Actor | null, fileId: string): Promise<string> {
  const file = await prisma.file.findUnique({ where: { id: fileId } });
  if (!file || file.status !== 'CLEAN') throw errors.notFound('file');
  const allowed =
    actor?.userId === file.ownerId ||
    (await canAccessAttachedFile(actor, file.id, file.purpose as FilePurpose));
  if (!allowed) throw errors.notFound('file');
  const type = allowedTypes[file.purpose as FilePurpose].find((t) => t.mime === file.detectedType);
  return storage.presignDownload(file.storageKey, {
    fileName: file.originalName,
    contentType: file.detectedType ?? 'application/octet-stream',
    inline: type?.inline ?? false,
  });
}

async function canAccessAttachedFile(
  actor: Actor | null,
  fileId: string,
  purpose: FilePurpose,
): Promise<boolean> {
  const userId = actor?.userId ?? null;
  switch (purpose) {
    case 'AVATAR': {
      const [freelancer, client] = await Promise.all([
        prisma.freelancerProfile.findFirst({
          where: { avatarFileId: fileId },
          select: { visibility: true, user: { select: { status: true } } },
        }),
        prisma.clientProfile.findFirst({
          where: { avatarFileId: fileId },
          select: { userId: true },
        }),
      ]);
      if (client) return true;
      return (
        !!freelancer &&
        canViewFreelancerProfile(freelancer.visibility, freelancer.user.status, actor, null)
      );
    }
    case 'PORTFOLIO': {
      const link = await prisma.portfolioAttachment.findFirst({
        where: { fileId },
        select: {
          project: {
            select: {
              profile: {
                select: { userId: true, visibility: true, user: { select: { status: true } } },
              },
            },
          },
        },
      });
      const profile = link?.project.profile;
      return (
        !!profile &&
        canViewFreelancerProfile(profile.visibility, profile.user.status, actor, profile.userId)
      );
    }
    case 'JOB_ATTACHMENT': {
      if (!userId) return false;
      const link = await prisma.jobAttachment.findFirst({
        where: { fileId },
        select: {
          job: {
            select: {
              clientId: true,
              status: true,
              visibility: true,
              moderationState: true,
              invitations: { where: { freelancerId: userId }, select: { id: true } },
            },
          },
        },
      });
      if (!link) return false;
      const job = link.job;
      if (job.clientId === userId) return true;
      if (job.moderationState !== 'ACTIVE' || job.status === 'DRAFT' || job.status === 'CANCELLED')
        return false;
      return job.visibility === 'PUBLIC' || job.invitations.length > 0;
    }
    case 'PROPOSAL_ATTACHMENT':
      if (!userId) return false;
      // RLS limits visible proposals to the proposal owner and the job owner.
      return withUserContext(
        userId,
        async (tx) => (await tx.proposalAttachment.count({ where: { fileId } })) > 0,
      );
    case 'DELIVERABLE':
      if (!userId) return false;
      return withUserContext(
        userId,
        async (tx) => (await tx.deliverableFile.count({ where: { fileId } })) > 0,
      );
    case 'MESSAGE_ATTACHMENT':
      if (!userId) return false;
      return withUserContext(
        userId,
        async (tx) => (await tx.messageAttachment.count({ where: { fileId } })) > 0,
      );
  }
}
