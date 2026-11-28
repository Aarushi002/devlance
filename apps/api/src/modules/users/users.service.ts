import { freelancerBiddingChecklist, type Workspace } from '@devlance/shared';
import { prisma } from '../../db/client.js';
import { withUserContext } from '../../db/context.js';
import type { Actor } from '../../http/context.js';
import { errors } from '../../http/errors.js';
import { writeAudit } from '../../services/audit.js';
import { recordSecurityEvent, SecurityEventType } from '../../services/security-events.js';

export async function getAccount(actor: Actor) {
  const [freelancer, staffRoles, unreadNotifications] = await Promise.all([
    prisma.freelancerProfile.findUnique({
      where: { userId: actor.userId },
      select: {
        headline: true,
        bio: true,
        primaryCategoryId: true,
        country: true,
        availability: true,
        _count: { select: { skills: true } },
      },
    }),
    prisma.userStaffRole.findMany({
      where: { userId: actor.userId },
      select: { role: { select: { name: true, permissions: { select: { permission: true } } } } },
    }),
    withUserContext(actor.userId, (tx) =>
      tx.notification.count({ where: { userId: actor.userId, readAt: null } }),
    ),
  ]);

  const permissions = [
    ...new Set(staffRoles.flatMap((r) => r.role.permissions.map((p) => p.permission))),
  ];
  return {
    id: actor.userId,
    name: actor.name,
    email: actor.email,
    emailVerified: actor.emailVerified,
    twoFactorEnabled: actor.twoFactorEnabled,
    capabilities: { client: actor.isClient, freelancer: actor.isFreelancer },
    activeWorkspace: actor.activeWorkspace,
    staff:
      permissions.length > 0 ? { roles: staffRoles.map((r) => r.role.name), permissions } : null,
    unreadNotifications,
    freelancerChecklist: actor.isFreelancer
      ? freelancerBiddingChecklist(
          freelancer
            ? {
                headline: freelancer.headline,
                bio: freelancer.bio,
                primaryCategoryId: freelancer.primaryCategoryId,
                country: freelancer.country,
                availability: freelancer.availability,
                skillCount: freelancer._count.skills,
              }
            : null,
          actor.emailVerified,
        )
      : null,
  };
}

export async function updateAccount(actor: Actor, input: { name: string }) {
  await prisma.user.update({ where: { id: actor.userId }, data: { name: input.name } });
}

/**
 * Activates the client or freelancer capability by creating the matching (empty) profile.
 * Idempotent. Never touches staff roles: marketplace capabilities and admin permissions are
 * separate systems.
 */
export async function activateCapability(actor: Actor, capability: 'client' | 'freelancer') {
  const workspace: Workspace = capability === 'client' ? 'CLIENT' : 'FREELANCER';
  await prisma.$transaction(async (tx) => {
    if (capability === 'client') {
      await tx.clientProfile.upsert({
        where: { userId: actor.userId },
        create: { userId: actor.userId, displayName: actor.name },
        update: {},
      });
    } else {
      await tx.freelancerProfile.upsert({
        where: { userId: actor.userId },
        create: { userId: actor.userId },
        update: {},
      });
    }
    const user = await tx.user.findUniqueOrThrow({
      where: { id: actor.userId },
      select: { primaryRole: true },
    });
    await tx.user.update({
      where: { id: actor.userId },
      data: { activeWorkspace: workspace, ...(user.primaryRole ? {} : { primaryRole: workspace }) },
    });
  });
  return { activeWorkspace: workspace };
}

export async function setWorkspace(actor: Actor, workspace: Workspace) {
  const allowed = workspace === 'CLIENT' ? actor.isClient : actor.isFreelancer;
  if (!allowed) throw errors.capabilityRequired(workspace === 'CLIENT' ? 'client' : 'freelancer');
  await prisma.user.update({ where: { id: actor.userId }, data: { activeWorkspace: workspace } });
  return { activeWorkspace: workspace };
}

/**
 * Starts account deletion: status PENDING_DELETION, all sessions revoked immediately. After the
 * configurable grace period the retention job anonymises the account (docs/database-schema.md).
 */
export async function requestDeletion(
  actor: Actor,
  meta: { ip: string | null; requestId: string },
) {
  const openContracts = await withUserContext(actor.userId, (tx) =>
    tx.contract.count({
      where: {
        OR: [{ clientId: actor.userId }, { freelancerId: actor.userId }],
        status: {
          in: ['PENDING_ACCEPTANCE', 'ACTIVE', 'SUBMITTED_FOR_REVIEW', 'REVISION_REQUESTED'],
        },
      },
    }),
  );
  if (openContracts > 0) {
    throw errors.conflict('Complete or cancel your open contracts before deleting your account.');
  }
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: actor.userId },
      data: { status: 'PENDING_DELETION', deletionRequestedAt: new Date() },
    });
    await tx.session.deleteMany({ where: { userId: actor.userId } });
    await writeAudit(
      {
        actorId: actor.userId,
        actorLabel: 'self',
        action: 'account.deletion_requested',
        targetType: 'user',
        targetId: actor.userId,
        ip: meta.ip,
        requestId: meta.requestId,
      },
      tx,
    );
  });
  await recordSecurityEvent({
    type: SecurityEventType.ACCOUNT_DELETION_REQUESTED,
    userId: actor.userId,
    ip: meta.ip,
    requestId: meta.requestId,
  });
}

/** Personal data export (DPDP / GDPR-style access right). Excludes secrets and other users' data. */
export async function exportData(actor: Actor) {
  const userId = actor.userId;
  const [user, freelancer, client, jobs] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        createdAt: true,
        primaryRole: true,
      },
    }),
    prisma.freelancerProfile.findUnique({
      where: { userId },
      include: {
        skills: { include: { skill: { select: { name: true } } } },
        experiences: true,
        educations: true,
        certifications: true,
        portfolio: true,
      },
    }),
    prisma.clientProfile.findUnique({ where: { userId } }),
    prisma.job.findMany({ where: { clientId: userId } }),
  ]);
  const scoped = await withUserContext(userId, async (tx) => ({
    proposals: await tx.proposal.findMany({ where: { freelancerId: userId } }),
    contracts: await tx.contract.findMany({
      where: { OR: [{ clientId: userId }, { freelancerId: userId }] },
    }),
    messagesSent: await tx.message.findMany({
      where: { senderId: userId, deletedAt: null },
      select: { id: true, conversationId: true, body: true, createdAt: true },
    }),
    reviewsWritten: await tx.review.findMany({ where: { reviewerId: userId } }),
  }));
  const signIns = await prisma.securityEvent.findMany({
    where: { userId, type: { in: ['SIGN_IN_SUCCESS', 'SIGN_IN_FAILURE'] } },
    select: { type: true, ip: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
  return JSON.parse(
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        user,
        freelancerProfile: freelancer,
        clientProfile: client,
        jobs,
        ...scoped,
        signIns,
      },
      (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v),
    ),
  ) as unknown;
}

export async function listOwnSecurityEvents(actor: Actor) {
  return prisma.securityEvent.findMany({
    where: { userId: actor.userId },
    select: { id: true, type: true, ip: true, userAgent: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
}
