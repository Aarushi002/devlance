import { env } from '../../config/env.js';
import {
  PLATFORM_SETTING_KEYS,
  platformSettingSchemas,
  StaffPermission,
  SUPER_ADMIN_ROLE_NAME,
  type PlatformSettingKey,
} from '@devlance/shared';
import type { z } from 'zod';
import type {
  adminReportQuery,
  adminUserQuery,
  auditQuery,
  staffRoleSchema,
} from '@devlance/shared';
import { type Prisma, prisma } from '../../db/client.js';
import type { Actor } from '../../http/context.js';
import { errors } from '../../http/errors.js';
import { enqueue } from '../../jobs/queue.js';
import { verifyAuditChain, writeAudit } from '../../services/audit.js';
import { pingClamd } from '../../services/clamav.js';
import { renderEmail } from '../../services/email.js';
import { recordSecurityEvent, SecurityEventType } from '../../services/security-events.js';
import { getSettings, invalidateSettingsCache } from '../../services/settings.js';
import { disconnectUser } from '../../sockets/index.js';

interface Meta {
  ip: string | null;
  requestId: string;
}

const label = (actor: Actor) => `staff:${actor.email}`;

async function isSuperAdmin(userId: string): Promise<boolean> {
  return (
    (await prisma.userStaffRole.count({
      where: { userId, role: { name: SUPER_ADMIN_ROLE_NAME, isSystem: true } },
    })) > 0
  );
}

// ----------------------------------------------------------------------------- overview

export async function overview(actor: Actor) {
  const since30 = new Date(Date.now() - 30 * 86_400_000);
  const [
    users,
    active,
    clients,
    freelancers,
    suspended,
    publishedJobs,
    openReports,
    overdueReports,
    metrics,
    dbOk,
    clamOk,
  ] = await Promise.all([
    prisma.user.count({ where: { status: { not: 'DELETED' } } }),
    prisma.securityEvent
      .groupBy({
        by: ['userId'],
        where: { type: 'SIGN_IN_SUCCESS', createdAt: { gte: since30 }, userId: { not: null } },
      })
      .then((r) => r.length),
    prisma.clientProfile.count(),
    prisma.freelancerProfile.count(),
    prisma.user.count({ where: { status: 'SUSPENDED' } }),
    prisma.job.count({ where: { status: 'PUBLISHED', moderationState: 'ACTIVE' } }),
    prisma.report.count({ where: { status: { in: ['OPEN', 'IN_REVIEW'] } } }),
    prisma.report.count({
      where: { status: { in: ['OPEN', 'IN_REVIEW'] }, dueAt: { lt: new Date() } },
    }),
    prisma.$queryRaw<{ m: Record<string, number> }[]>`SELECT admin_platform_metrics() AS m`,
    prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
    env.FILE_SCANNING === 'clamav' ? pingClamd() : Promise.resolve(false),
  ]);
  const signups = await prisma.$queryRaw<{ day: Date; count: bigint }[]>`
    SELECT date_trunc('day', created_at) AS day, count(*) AS count
      FROM users WHERE created_at >= now() - interval '30 days'
     GROUP BY 1 ORDER BY 1`;
  const recentAdminActivity = actor.staffPermissions?.has(StaffPermission.AUDIT_READ)
    ? await prisma.auditLog.findMany({
        orderBy: { seq: 'desc' },
        take: 8,
        select: {
          id: true,
          actorLabel: true,
          action: true,
          targetType: true,
          targetId: true,
          createdAt: true,
        },
      })
    : null;
  const raw = metrics[0]?.m ?? {};
  return {
    users: { total: users, activeLast30Days: active, clients, freelancers, suspended },
    jobs: { published: publishedJobs },
    contracts: {
      active: Number(raw['activeContracts'] ?? 0),
      pending: Number(raw['pendingContracts'] ?? 0),
      completed: Number(raw['completedContracts'] ?? 0),
    },
    activity: {
      proposalsLast30Days: Number(raw['proposalsLast30Days'] ?? 0),
      messagesLast30Days: Number(raw['messagesLast30Days'] ?? 0),
    },
    moderation: { openReports, overdueReports },
    signupsLast30Days: signups.map((s) => ({
      day: s.day.toISOString().slice(0, 10),
      count: Number(s.count),
    })),
    recentAdminActivity,
    health: { database: dbOk, malwareScanner: clamOk },
  };
}

// ----------------------------------------------------------------------------- users

export async function listUsers(query: z.infer<typeof adminUserQuery>) {
  const where: Prisma.UserWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: 'insensitive' } },
            { email: { contains: query.q, mode: 'insensitive' } },
          ],
        }
      : {}),
    ...(query.capability === 'client' ? { clientProfile: { isNot: null } } : {}),
    ...(query.capability === 'freelancer' ? { freelancerProfile: { isNot: null } } : {}),
    ...(query.capability === 'staff' ? { staffRoles: { some: {} } } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        status: true,
        twoFactorEnabled: true,
        createdAt: true,
        clientProfile: { select: { userId: true } },
        freelancerProfile: { select: { userId: true } },
        staffRoles: { select: { role: { select: { name: true } } } },
      },
    }),
  ]);
  return {
    items: rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      emailVerified: u.emailVerified,
      status: u.status,
      twoFactorEnabled: u.twoFactorEnabled,
      createdAt: u.createdAt,
      isClient: !!u.clientProfile,
      isFreelancer: !!u.freelancerProfile,
      staffRoles: u.staffRoles.map((r) => r.role.name),
    })),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}

export async function getUser(actor: Actor, id: string) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      emailVerified: true,
      status: true,
      twoFactorEnabled: true,
      createdAt: true,
      suspendedAt: true,
      deletionRequestedAt: true,
      clientProfile: { select: { displayName: true, companyName: true, country: true } },
      freelancerProfile: { select: { headline: true, country: true, visibility: true } },
      staffRoles: { select: { grantedAt: true, role: { select: { id: true, name: true } } } },
      _count: { select: { jobs: true, sessions: true } },
    },
  });
  if (!user) throw errors.notFound('user');
  const [reportsAgainst, securityEvents, auditHistory] = await Promise.all([
    prisma.report.count({ where: { targetUserId: id } }),
    actor.staffPermissions?.has(StaffPermission.SECURITY_READ)
      ? prisma.securityEvent.findMany({
          where: { userId: id },
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: { id: true, type: true, ip: true, createdAt: true },
        })
      : Promise.resolve(null),
    actor.staffPermissions?.has(StaffPermission.AUDIT_READ)
      ? prisma.auditLog.findMany({
          where: { targetType: 'user', targetId: id },
          orderBy: { seq: 'desc' },
          take: 20,
          select: { id: true, actorLabel: true, action: true, reason: true, createdAt: true },
        })
      : Promise.resolve(null),
  ]);
  return {
    ...user,
    activeSessions: user._count.sessions,
    jobsPosted: user._count.jobs,
    reportsAgainst,
    securityEvents,
    auditHistory,
  };
}

export async function setUserStatus(
  actor: Actor,
  id: string,
  action: 'suspend' | 'reactivate',
  reason: string,
  meta: Meta,
) {
  if (id === actor.userId) throw errors.forbidden('You cannot change your own account status.');
  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, status: true, email: true, name: true },
  });
  if (!target) throw errors.notFound('user');
  // Only a super administrator may suspend another super administrator.
  if ((await isSuperAdmin(id)) && !actor.staffPermissions?.has(StaffPermission.ADMINS_MANAGE))
    throw errors.forbidden();
  if (action === 'suspend' && target.status === 'SUSPENDED')
    throw errors.invalidTransition('The account is already suspended.');
  if (action === 'reactivate' && !['SUSPENDED', 'PENDING_DELETION'].includes(target.status)) {
    throw errors.invalidTransition('The account is not suspended.');
  }
  const status = action === 'suspend' ? 'SUSPENDED' : 'ACTIVE';
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id },
      data:
        action === 'suspend'
          ? { status, suspendedAt: new Date() }
          : { status, suspendedAt: null, deletionRequestedAt: null },
    });
    if (action === 'suspend') await tx.session.deleteMany({ where: { userId: id } });
    await writeAudit(
      {
        actorId: actor.userId,
        actorLabel: label(actor),
        action: `user.${action}`,
        targetType: 'user',
        targetId: id,
        reason,
        before: { status: target.status },
        after: { status },
        ip: meta.ip,
        requestId: meta.requestId,
      },
      tx,
    );
    await enqueue(
      'email.send',
      renderEmail({
        to: target.email,
        subject:
          action === 'suspend'
            ? 'Your account has been suspended'
            : 'Your account has been reactivated',
        greetingName: target.name,
        paragraphs:
          action === 'suspend'
            ? [
                'Your account was suspended by our moderation team and you have been signed out.',
                `Reason: ${reason}`,
                'If you believe this is a mistake, reply to this email.',
              ]
            : ['Your account has been reactivated. You can sign in again.'],
      }),
      { tx },
    );
  });
  if (action === 'suspend') disconnectUser(id);
  await recordSecurityEvent({
    type:
      action === 'suspend'
        ? SecurityEventType.ACCOUNT_SUSPENDED
        : SecurityEventType.ACCOUNT_REACTIVATED,
    userId: id,
    ip: meta.ip,
    requestId: meta.requestId,
    metadata: { by: actor.userId },
  });
  return { id, status };
}

// ----------------------------------------------------------------------------- jobs

export async function listJobsForModeration(query: {
  q?: string;
  moderation?: 'ACTIVE' | 'REMOVED';
  reported?: boolean;
  page: number;
  pageSize: number;
}) {
  const reportedIds = query.reported
    ? (
        await prisma.report.findMany({
          where: { targetType: 'JOB', status: { in: ['OPEN', 'IN_REVIEW'] } },
          select: { targetId: true },
        })
      ).map((r) => r.targetId)
    : null;
  const where: Prisma.JobWhereInput = {
    status: { not: 'DRAFT' },
    ...(query.moderation ? { moderationState: query.moderation } : {}),
    ...(query.q ? { title: { contains: query.q, mode: 'insensitive' } } : {}),
    ...(reportedIds ? { id: { in: reportedIds } } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.job.count({ where }),
    prisma.job.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        id: true,
        title: true,
        status: true,
        moderationState: true,
        moderationNote: true,
        publishedAt: true,
        proposalCount: true,
        client: { select: { id: true, name: true } },
      },
    }),
  ]);
  return { items: rows, page: query.page, pageSize: query.pageSize, total };
}

export async function moderateJob(
  actor: Actor,
  id: string,
  action: 'remove' | 'restore',
  reason: string,
  meta: Meta,
) {
  const job = await prisma.job.findUnique({
    where: { id },
    select: { id: true, title: true, moderationState: true, clientId: true },
  });
  if (!job) throw errors.notFound('job');
  const moderationState = action === 'remove' ? 'REMOVED' : 'ACTIVE';
  if (job.moderationState === moderationState) throw errors.invalidTransition();
  await prisma.$transaction(async (tx) => {
    await tx.job.update({ where: { id }, data: { moderationState, moderationNote: reason } });
    await writeAudit(
      {
        actorId: actor.userId,
        actorLabel: label(actor),
        action: `job.${action}`,
        targetType: 'job',
        targetId: id,
        reason,
        before: { moderationState: job.moderationState },
        after: { moderationState },
        ip: meta.ip,
        requestId: meta.requestId,
      },
      tx,
    );
  });
  return { id, moderationState };
}

// ----------------------------------------------------------------------------- reviews

export async function listReviewsForModeration(query: {
  moderation?: 'ACTIVE' | 'REMOVED';
  page: number;
  pageSize: number;
}) {
  const where: Prisma.ReviewWhereInput = {
    publishedAt: { not: null },
    ...(query.moderation ? { moderationState: query.moderation } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.review.count({ where }),
    prisma.review.findMany({
      where,
      orderBy: { publishedAt: 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        id: true,
        rating: true,
        body: true,
        publishedAt: true,
        moderationState: true,
        moderationNote: true,
        reviewer: { select: { id: true, name: true } },
        reviewee: { select: { id: true, name: true } },
      },
    }),
  ]);
  return { items: rows, page: query.page, pageSize: query.pageSize, total };
}

export async function moderateReview(
  actor: Actor,
  id: string,
  action: 'hide' | 'restore',
  reason: string,
  meta: Meta,
) {
  const review = await prisma.review.findFirst({
    where: { id, publishedAt: { not: null } },
    select: { moderationState: true },
  });
  if (!review) throw errors.notFound('review');
  const moderationState = action === 'hide' ? 'REMOVED' : 'ACTIVE';
  await prisma.$transaction(async (tx) => {
    await tx.review.update({ where: { id }, data: { moderationState, moderationNote: reason } });
    await writeAudit(
      {
        actorId: actor.userId,
        actorLabel: label(actor),
        action: `review.${action}`,
        targetType: 'review',
        targetId: id,
        reason,
        before: { moderationState: review.moderationState },
        after: { moderationState },
        ip: meta.ip,
        requestId: meta.requestId,
      },
      tx,
    );
  });
  return { id, moderationState };
}

// ----------------------------------------------------------------------------- reports

export async function listReports(query: z.infer<typeof adminReportQuery>) {
  const where: Prisma.ReportWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.category ? { category: query.category } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.report.count({ where }),
    prisma.report.findMany({
      where,
      orderBy: [{ status: 'asc' }, { dueAt: 'asc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        id: true,
        targetType: true,
        targetId: true,
        targetUserId: true,
        category: true,
        status: true,
        dueAt: true,
        createdAt: true,
        assignedTo: { select: { id: true, name: true } },
      },
    }),
  ]);
  return { items: rows, page: query.page, pageSize: query.pageSize, total };
}

export async function getReport(id: string) {
  const report = await prisma.report.findUnique({
    where: { id },
    include: {
      reporter: { select: { id: true, name: true } },
      assignedTo: { select: { id: true, name: true } },
    },
  });
  if (!report) throw errors.notFound('report');
  const targetUser = report.targetUserId
    ? await prisma.user.findUnique({
        where: { id: report.targetUserId },
        select: { id: true, name: true, status: true },
      })
    : null;
  return { ...report, targetUser };
}

export async function resolveReport(
  actor: Actor,
  id: string,
  input: { status: 'IN_REVIEW' | 'ACTIONED' | 'DISMISSED'; resolutionNote: string },
  meta: Meta,
) {
  const report = await prisma.report.findUnique({ where: { id }, select: { status: true } });
  if (!report) throw errors.notFound('report');
  if (['ACTIONED', 'DISMISSED'].includes(report.status))
    throw errors.invalidTransition('This report is already resolved.');
  const resolved = input.status !== 'IN_REVIEW';
  await prisma.$transaction(async (tx) => {
    await tx.report.update({
      where: { id },
      data: {
        status: input.status,
        resolutionNote: input.resolutionNote || null,
        assignedToId: actor.userId,
        resolvedAt: resolved ? new Date() : null,
      },
    });
    await writeAudit(
      {
        actorId: actor.userId,
        actorLabel: label(actor),
        action: `report.${input.status.toLowerCase()}`,
        targetType: 'report',
        targetId: id,
        reason: input.resolutionNote || null,
        before: { status: report.status },
        after: { status: input.status },
        ip: meta.ip,
        requestId: meta.requestId,
      },
      tx,
    );
  });
  return { id, status: input.status };
}

// ----------------------------------------------------------------------------- taxonomy

const slugify = (name: string) =>
  name
    .toLowerCase()
    .replace(/\+/g, 'plus')
    .replace(/#/g, 'sharp')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);

export async function saveCategory(
  actor: Actor,
  id: string | null,
  input: { name: string; description: string; active: boolean },
  meta: Meta,
) {
  const data = { name: input.name, description: input.description, active: input.active };
  const category = id
    ? await prisma.category.update({ where: { id }, data })
    : await prisma.category.create({
        data: {
          ...data,
          slug: slugify(input.name),
          sortOrder: (await prisma.category.count()) + 1,
        },
      });
  await writeAudit({
    actorId: actor.userId,
    actorLabel: label(actor),
    action: id ? 'category.update' : 'category.create',
    targetType: 'category',
    targetId: category.id,
    after: data,
    ip: meta.ip,
    requestId: meta.requestId,
  });
  return category;
}

export async function saveSkill(
  actor: Actor,
  id: string | null,
  input: { name: string; categoryId: string; active: boolean },
  meta: Meta,
) {
  const category = await prisma.category.findUnique({ where: { id: input.categoryId } });
  if (!category) throw errors.validation([{ path: 'categoryId', message: 'Unknown category' }]);
  const skill = id
    ? await prisma.skill.update({ where: { id }, data: input })
    : await prisma.skill.create({ data: { ...input, slug: slugify(input.name) } });
  await writeAudit({
    actorId: actor.userId,
    actorLabel: label(actor),
    action: id ? 'skill.update' : 'skill.create',
    targetType: 'skill',
    targetId: skill.id,
    after: input,
    ip: meta.ip,
    requestId: meta.requestId,
  });
  return skill;
}

export async function listTaxonomy() {
  return prisma.category.findMany({
    orderBy: { sortOrder: 'asc' },
    include: {
      skills: {
        orderBy: { name: 'asc' },
        select: { id: true, name: true, slug: true, active: true },
      },
      _count: { select: { jobs: true } },
    },
  });
}

// ----------------------------------------------------------------------------- audit & security

export async function listAuditLogs(query: z.infer<typeof auditQuery>) {
  const where: Prisma.AuditLogWhereInput = {
    ...(query.action ? { action: { startsWith: query.action } } : {}),
    ...(query.actorId ? { actorId: query.actorId } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { seq: 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      omit: { prevHash: true, hash: true },
    }),
  ]);
  return {
    items: rows.map((r) => ({ ...r, seq: r.seq.toString() })),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}

export const verifyAudit = verifyAuditChain;

export async function listSecurityEvents(query: {
  type?: string;
  userId?: string;
  page: number;
  pageSize: number;
}) {
  const where: Prisma.SecurityEventWhereInput = {
    ...(query.type ? { type: query.type } : {}),
    ...(query.userId ? { userId: query.userId } : {}),
  };
  const since24 = new Date(Date.now() - 86_400_000);
  const [total, rows, last24h] = await Promise.all([
    prisma.securityEvent.count({ where }),
    prisma.securityEvent.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.securityEvent.groupBy({
      by: ['type'],
      where: { createdAt: { gte: since24 } },
      _count: { _all: true },
    }),
  ]);
  return {
    items: rows,
    page: query.page,
    pageSize: query.pageSize,
    total,
    last24h: Object.fromEntries(last24h.map((r) => [r.type, r._count._all])),
  };
}

// ----------------------------------------------------------------------------- settings

export async function listSettings() {
  const values = await getSettings();
  return PLATFORM_SETTING_KEYS.map((key) => ({ key, value: values[key] }));
}

export async function updateSetting(
  actor: Actor,
  key: string,
  value: number,
  reason: string,
  meta: Meta,
) {
  if (!(PLATFORM_SETTING_KEYS as readonly string[]).includes(key)) throw errors.notFound('setting');
  const typedKey = key as PlatformSettingKey;
  const parsed = platformSettingSchemas[typedKey].safeParse(value);
  if (!parsed.success)
    throw errors.validation([
      { path: 'value', message: parsed.error.issues[0]?.message ?? 'Invalid value' },
    ]);
  const before = (await getSettings())[typedKey];
  await prisma.$transaction(async (tx) => {
    await tx.platformSetting.upsert({
      where: { key },
      create: { key, value: parsed.data, updatedById: actor.userId },
      update: { value: parsed.data, updatedById: actor.userId },
    });
    await writeAudit(
      {
        actorId: actor.userId,
        actorLabel: label(actor),
        action: 'setting.update',
        targetType: 'setting',
        targetId: key,
        reason,
        before: { value: before },
        after: { value: parsed.data },
        ip: meta.ip,
        requestId: meta.requestId,
      },
      tx,
    );
  });
  invalidateSettingsCache();
  return { key, value: parsed.data };
}

// ----------------------------------------------------------------------------- staff roles

export async function listStaffRoles() {
  return prisma.staffRole.findMany({
    orderBy: { createdAt: 'asc' },
    include: {
      permissions: { select: { permission: true } },
      holders: {
        select: {
          grantedAt: true,
          user: { select: { id: true, name: true, email: true, twoFactorEnabled: true } },
        },
      },
    },
  });
}

export async function saveStaffRole(
  actor: Actor,
  id: string | null,
  input: z.infer<typeof staffRoleSchema>,
  meta: Meta,
) {
  // admins.manage can only be held through the built-in super administrator role.
  if (input.permissions.includes(StaffPermission.ADMINS_MANAGE)) {
    throw errors.validation([
      { path: 'permissions', message: 'Staff management is reserved for super administrators.' },
    ]);
  }
  const role = await prisma.$transaction(async (tx) => {
    if (id) {
      const existing = await tx.staffRole.findUnique({ where: { id } });
      if (!existing) throw errors.notFound('role');
      if (existing.isSystem) throw errors.forbidden('Built-in roles cannot be changed.');
    }
    const saved = id
      ? await tx.staffRole.update({
          where: { id },
          data: { name: input.name, description: input.description },
        })
      : await tx.staffRole.create({ data: { name: input.name, description: input.description } });
    await tx.staffRolePermission.deleteMany({ where: { roleId: saved.id } });
    await tx.staffRolePermission.createMany({
      data: input.permissions.map((permission) => ({ roleId: saved.id, permission })),
    });
    await writeAudit(
      {
        actorId: actor.userId,
        actorLabel: label(actor),
        action: id ? 'staff_role.update' : 'staff_role.create',
        targetType: 'staff_role',
        targetId: saved.id,
        after: { name: input.name, permissions: input.permissions.join(',') },
        ip: meta.ip,
        requestId: meta.requestId,
      },
      tx,
    );
    return saved;
  });
  return role;
}

export async function assignStaffRole(
  actor: Actor,
  userId: string,
  roleId: string,
  reason: string,
  meta: Meta,
) {
  const [user, role] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { status: true, emailVerified: true },
    }),
    prisma.staffRole.findUnique({ where: { id: roleId } }),
  ]);
  if (!user || user.status !== 'ACTIVE' || !user.emailVerified) throw errors.notFound('user');
  if (!role) throw errors.notFound('role');
  await prisma.$transaction(async (tx) => {
    await tx.userStaffRole.upsert({
      where: { userId_roleId: { userId, roleId } },
      create: { userId, roleId, grantedById: actor.userId },
      update: {},
    });
    await writeAudit(
      {
        actorId: actor.userId,
        actorLabel: label(actor),
        action: 'staff_role.assign',
        targetType: 'user',
        targetId: userId,
        reason,
        after: { role: role.name },
        ip: meta.ip,
        requestId: meta.requestId,
      },
      tx,
    );
  });
  await recordSecurityEvent({
    type: SecurityEventType.ROLE_CHANGED,
    userId,
    ip: meta.ip,
    requestId: meta.requestId,
    metadata: { granted: role.name, by: actor.userId },
  });
}

export async function revokeStaffRole(
  actor: Actor,
  userId: string,
  roleId: string,
  reason: string,
  meta: Meta,
) {
  const role = await prisma.staffRole.findUnique({ where: { id: roleId } });
  if (!role) throw errors.notFound('role');
  await prisma.$transaction(async (tx) => {
    if (role.name === SUPER_ADMIN_ROLE_NAME && role.isSystem) {
      const holders = await tx.userStaffRole.count({ where: { roleId } });
      if (holders <= 1)
        throw errors.invalidTransition('The last super administrator cannot be removed.');
    }
    const removed = await tx.userStaffRole.deleteMany({ where: { userId, roleId } });
    if (removed.count === 0) throw errors.notFound('assignment');
    await writeAudit(
      {
        actorId: actor.userId,
        actorLabel: label(actor),
        action: 'staff_role.revoke',
        targetType: 'user',
        targetId: userId,
        reason,
        before: { role: role.name },
        ip: meta.ip,
        requestId: meta.requestId,
      },
      tx,
    );
  });
  await recordSecurityEvent({
    type: SecurityEventType.ROLE_CHANGED,
    userId,
    ip: meta.ip,
    requestId: meta.requestId,
    metadata: { revoked: role.name, by: actor.userId },
  });
}

export async function listContactMessages(page: number, pageSize: number) {
  const [total, items] = await Promise.all([
    prisma.contactMessage.count(),
    prisma.contactMessage.findMany({
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      omit: { ip: true },
    }),
  ]);
  return { items, page, pageSize, total };
}
