import type { ReportCategory, ReportTargetType } from '@devlance/shared';
import { Prisma, prisma } from '../../db/client.js';
import { withUserContext } from '../../db/context.js';
import type { Actor } from '../../http/context.js';
import { errors } from '../../http/errors.js';

/** Moderation response target agreed with the owner (24–48 h); the due date uses the upper bound. */
const MODERATION_TARGET_HOURS = 48;

interface Evidence {
  targetUserId: string | null;
  snapshot: Record<string, string | null>;
}

/**
 * Captures evidence AS THE REPORTER SEES IT, under the reporter's own access rights. Moderators
 * later read this snapshot instead of being granted access to private conversations or files.
 * If the reporter cannot see the target, the report is refused (no probing of private ids).
 */
async function captureEvidence(
  actor: Actor,
  type: ReportTargetType,
  id: string,
): Promise<Evidence> {
  switch (type) {
    case 'USER': {
      const user = await prisma.user.findUnique({
        where: { id },
        select: {
          id: true,
          name: true,
          freelancerProfile: { select: { headline: true, bio: true } },
          clientProfile: { select: { displayName: true, about: true } },
        },
      });
      if (!user) throw errors.notFound('user');
      return {
        targetUserId: user.id,
        snapshot: {
          name: user.name,
          headline: user.freelancerProfile?.headline ?? null,
          bio: user.freelancerProfile?.bio?.slice(0, 2000) ?? null,
          clientDisplayName: user.clientProfile?.displayName ?? null,
          clientAbout: user.clientProfile?.about?.slice(0, 2000) ?? null,
        },
      };
    }
    case 'JOB': {
      const job = await prisma.job.findFirst({
        where: {
          id,
          OR: [
            { visibility: 'PUBLIC' },
            { clientId: actor.userId },
            { invitations: { some: { freelancerId: actor.userId } } },
          ],
          status: { notIn: ['DRAFT'] },
        },
        select: { clientId: true, title: true, description: true },
      });
      if (!job) throw errors.notFound('job');
      return {
        targetUserId: job.clientId,
        snapshot: { title: job.title, description: job.description.slice(0, 4000) },
      };
    }
    case 'PROPOSAL':
    case 'MESSAGE':
    case 'REVIEW':
      return withUserContext(actor.userId, async (tx): Promise<Evidence> => {
        if (type === 'PROPOSAL') {
          const p = await tx.proposal.findUnique({
            where: { id },
            select: { freelancerId: true, coverLetter: true },
          });
          if (!p) throw errors.notFound('proposal');
          return {
            targetUserId: p.freelancerId,
            snapshot: { coverLetter: p.coverLetter.slice(0, 4000) },
          };
        }
        if (type === 'MESSAGE') {
          const m = await tx.message.findUnique({
            where: { id },
            select: { senderId: true, body: true, createdAt: true, deletedAt: true },
          });
          if (!m || m.senderId === actor.userId) throw errors.notFound('message');
          return {
            targetUserId: m.senderId,
            snapshot: {
              body: m.deletedAt ? '[deleted before report]' : m.body.slice(0, 4000),
              sentAt: m.createdAt.toISOString(),
            },
          };
        }
        const r = await tx.review.findUnique({
          where: { id },
          select: { reviewerId: true, body: true, rating: true },
        });
        if (!r) throw errors.notFound('review');
        return { targetUserId: r.reviewerId, snapshot: { body: r.body, rating: String(r.rating) } };
      });
    case 'FILE': {
      const file = await prisma.file.findUnique({
        where: { id },
        select: {
          ownerId: true,
          originalName: true,
          detectedType: true,
          sha256: true,
          purpose: true,
        },
      });
      if (!file) throw errors.notFound('file');
      // Metadata only: moderators never receive the file contents through a report.
      return {
        targetUserId: file.ownerId,
        snapshot: {
          name: file.originalName,
          type: file.detectedType,
          sha256: file.sha256,
          purpose: file.purpose,
        },
      };
    }
  }
}

export async function createReport(
  actor: Actor,
  input: {
    targetType: ReportTargetType;
    targetId: string;
    category: ReportCategory;
    details: string;
  },
) {
  const evidence = await captureEvidence(actor, input.targetType, input.targetId);
  if (evidence.targetUserId === actor.userId)
    throw errors.validation([{ path: 'targetId', message: 'You cannot report your own content.' }]);
  try {
    const report = await prisma.report.create({
      data: {
        reporterId: actor.userId,
        targetType: input.targetType,
        targetId: input.targetId,
        targetUserId: evidence.targetUserId,
        category: input.category,
        details: input.details,
        evidenceSnapshot: evidence.snapshot,
        dueAt: new Date(Date.now() + MODERATION_TARGET_HOURS * 3_600_000),
      },
      select: { id: true, status: true, createdAt: true },
    });
    return report;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw errors.conflict('You already have an open report for this.');
    }
    throw error;
  }
}

export async function listOwnReports(actor: Actor) {
  return prisma.report.findMany({
    where: { reporterId: actor.userId },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: {
      id: true,
      targetType: true,
      category: true,
      status: true,
      createdAt: true,
      resolvedAt: true,
    },
  });
}
