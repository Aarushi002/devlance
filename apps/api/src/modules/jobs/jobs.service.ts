import {
  findTransition,
  JOB_EDITABLE_STATES,
  jobMachine,
  type JobAction,
  type JobInput,
  type JobSearchQuery,
  type JobStatus,
  isEligibleToBid,
} from '@devlance/shared';
import type { z } from 'zod';
import type { myJobsQuery } from '@devlance/shared';
import { type Prisma, prisma, type Tx } from '../../db/client.js';
import { withUserContext } from '../../db/context.js';
import type { Actor } from '../../http/context.js';
import { errors } from '../../http/errors.js';
import {
  createNotification,
  publishNotifications,
  type CreatedNotification,
} from '../../services/notifications.js';
import { assertAttachableFiles } from '../files/files.service.js';
import { jobSummarySelect, publicJobWhere, toJobSummary } from './jobs.dto.js';

const MAX_SEARCH_IDS = 2000;

function moneyFields(input: JobInput) {
  const big = (v: string | null) => (v === null ? null : BigInt(v));
  return input.projectType === 'FIXED'
    ? {
        budgetMinMinor: big(input.budgetMinMinor),
        budgetMaxMinor: big(input.budgetMaxMinor),
        hourlyRateMinMinor: null,
        hourlyRateMaxMinor: null,
        estimatedHours: null,
      }
    : {
        budgetMinMinor: null,
        budgetMaxMinor: null,
        hourlyRateMinMinor: big(input.hourlyRateMinMinor),
        hourlyRateMaxMinor: big(input.hourlyRateMaxMinor),
        estimatedHours: input.estimatedHours,
      };
}

async function validateReferences(tx: Tx, actor: Actor, input: JobInput) {
  const [category, skills] = await Promise.all([
    tx.category.findFirst({ where: { id: input.categoryId, active: true }, select: { id: true } }),
    tx.skill.count({ where: { id: { in: input.skillIds }, active: true } }),
  ]);
  if (!category) throw errors.validation([{ path: 'categoryId', message: 'Unknown category' }]);
  if (skills !== input.skillIds.length)
    throw errors.validation([{ path: 'skillIds', message: 'Unknown skill' }]);
  await assertAttachableFiles(tx, actor.userId, input.attachmentFileIds, 'JOB_ATTACHMENT');
  if (input.deadline && input.proposalDeadline && input.proposalDeadline > input.deadline) {
    throw errors.validation([
      {
        path: 'proposalDeadline',
        message: 'Proposal deadline must be before the project deadline',
      },
    ]);
  }
}

function descriptiveFields(input: JobInput) {
  return {
    title: input.title,
    description: input.description,
    categoryId: input.categoryId,
    experienceLevel: input.experienceLevel,
    projectType: input.projectType,
    currency: input.currency,
    ...moneyFields(input),
    estimatedDuration: input.estimatedDuration,
    deadline: input.deadline ? new Date(input.deadline) : null,
    proposalDeadline: input.proposalDeadline ? new Date(input.proposalDeadline) : null,
    visibility: input.visibility,
  };
}

export async function createJob(actor: Actor, input: JobInput) {
  return prisma.$transaction(async (tx) => {
    await validateReferences(tx, actor, input);
    const job = await tx.job.create({
      data: {
        ...descriptiveFields(input),
        clientId: actor.userId,
        status: 'DRAFT',
        skills: { create: input.skillIds.map((skillId) => ({ skillId })) },
        attachments: { create: input.attachmentFileIds.map((fileId) => ({ fileId })) },
      },
      select: { id: true, status: true },
    });
    return job;
  });
}

/** Loads a job the actor owns, locking the row for the rest of the transaction. */
async function lockOwnedJob(tx: Tx, actor: Actor, id: string) {
  const rows = await tx.$queryRaw<
    {
      id: string;
      client_id: string;
      status: JobStatus;
      proposal_count: number;
      project_type: string;
      currency: string;
      title: string;
      proposal_deadline: Date | null;
    }[]
  >`
    SELECT id, client_id, status, proposal_count, project_type, currency, title, proposal_deadline
      FROM jobs WHERE id = ${id}::uuid FOR UPDATE`;
  const job = rows[0];
  // Another client's job is reported as not found: existence is not revealed by id probing.
  if (!job || job.client_id !== actor.userId) throw errors.notFound('job');
  return job;
}

export async function updateJob(actor: Actor, id: string, input: JobInput) {
  return prisma.$transaction(async (tx) => {
    const job = await lockOwnedJob(tx, actor, id);
    if (!JOB_EDITABLE_STATES.includes(job.status))
      throw errors.invalidTransition('This job can no longer be edited.');
    if (
      job.proposal_count > 0 &&
      (job.project_type !== input.projectType || job.currency !== input.currency)
    ) {
      throw errors.invalidTransition(
        'Project type and currency cannot change after proposals have been received.',
      );
    }
    await validateReferences(tx, actor, input);
    await tx.jobSkill.deleteMany({ where: { jobId: id } });
    await tx.jobAttachment.deleteMany({ where: { jobId: id } });
    await tx.job.update({
      where: { id },
      data: {
        ...descriptiveFields(input),
        skills: { create: input.skillIds.map((skillId) => ({ skillId })) },
        attachments: { create: input.attachmentFileIds.map((fileId) => ({ fileId })) },
      },
    });
    return { id };
  });
}

export async function deleteDraft(actor: Actor, id: string) {
  await prisma.$transaction(async (tx) => {
    const job = await lockOwnedJob(tx, actor, id);
    if (job.status !== 'DRAFT')
      throw errors.invalidTransition('Only drafts can be deleted. Cancel the job instead.');
    await tx.job.delete({ where: { id } });
  });
}

/**
 * Owner-initiated status changes. The requested action is looked up in the shared state machine;
 * system-only transitions (award, start, complete…) are never reachable from here.
 */
export async function transitionJob(
  actor: Actor,
  id: string,
  action: Extract<JobAction, 'publish' | 'pause' | 'resume' | 'close' | 'cancel'>,
) {
  const notifications: (CreatedNotification | null)[] = [];
  const result = await withUserContext(actor.userId, async (tx) => {
    const job = await lockOwnedJob(tx, actor, id);
    const transition = findTransition(jobMachine, action, job.status);
    if (!transition || transition.actor !== 'owner') throw errors.invalidTransition();

    const data: Prisma.JobUpdateInput = { status: transition.to };
    if (action === 'publish') {
      const today = new Date().toISOString().slice(0, 10);
      if (job.proposal_deadline && job.proposal_deadline.toISOString().slice(0, 10) < today) {
        throw errors.validation([
          {
            path: 'proposalDeadline',
            message: 'The proposal deadline has passed. Update it before publishing.',
          },
        ]);
      }
      data.publishedAt = new Date();
    }
    if (action === 'close' || action === 'cancel') data.closedAt = new Date();
    await tx.job.update({ where: { id }, data });

    if (action === 'close' || action === 'cancel') {
      // Open proposals on a closed/cancelled job are rejected; their authors are told.
      const open = await tx.proposal.findMany({
        where: { jobId: id, status: { in: ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED'] } },
        select: { id: true, freelancerId: true },
      });
      await tx.proposal.updateMany({
        where: { id: { in: open.map((p) => p.id) } },
        data: { status: 'REJECTED', statusChangedAt: new Date() },
      });
      for (const p of open) {
        notifications.push(
          await createNotification(tx, {
            userId: p.freelancerId,
            type: 'PROPOSAL_REJECTED',
            title: `"${job.title}" is no longer accepting proposals`,
            body:
              action === 'cancel'
                ? 'The client cancelled this job.'
                : 'The client closed this job.',
            link: `/app/proposals/${p.id}`,
            dedupeKey: `proposal-closed:${p.id}`,
          }),
        );
      }
    }
    return { id, status: transition.to };
  });
  publishNotifications(notifications);
  return result;
}

interface Viewer {
  actor: Actor | null;
}

/** Full job detail with viewer-specific flags. Visibility rules: docs/security/access-control-matrix.md. */
export async function getJob({ actor }: Viewer, id: string) {
  const job = await prisma.job.findUnique({
    where: { id },
    select: {
      ...jobSummarySelect,
      clientId: true,
      moderationState: true,
      attachments: {
        select: {
          file: {
            select: {
              id: true,
              originalName: true,
              detectedType: true,
              sizeBytes: true,
              status: true,
            },
          },
        },
      },
      invitations: actor
        ? { where: { freelancerId: actor.userId }, select: { id: true, status: true } }
        : false,
      client: {
        select: {
          id: true,
          status: true,
          createdAt: true,
          clientProfile: {
            select: { displayName: true, companyName: true, country: true, companySize: true },
          },
        },
      },
    },
  });
  if (!job) throw errors.notFound('job');
  const isOwner = actor?.userId === job.clientId;
  const invitation = Array.isArray(job.invitations) ? job.invitations[0] : undefined;
  const publiclyVisible =
    job.moderationState === 'ACTIVE' &&
    job.client.status === 'ACTIVE' &&
    !['DRAFT', 'CANCELLED'].includes(job.status) &&
    (job.visibility === 'PUBLIC' || !!invitation);
  if (!isOwner && !publiclyVisible) throw errors.notFound('job');

  let viewerState: Record<string, unknown> | null = null;
  if (actor && !isOwner) {
    const [ownProposal, saved, freelancerProfile] = await Promise.all([
      withUserContext(actor.userId, (tx) =>
        tx.proposal.findUnique({
          where: { jobId_freelancerId: { jobId: id, freelancerId: actor.userId } },
          select: { id: true, status: true },
        }),
      ),
      prisma.savedJob.findUnique({ where: { userId_jobId: { userId: actor.userId, jobId: id } } }),
      actor.isFreelancer
        ? prisma.freelancerProfile.findUnique({
            where: { userId: actor.userId },
            select: {
              headline: true,
              bio: true,
              primaryCategoryId: true,
              country: true,
              availability: true,
              _count: { select: { skills: true } },
            },
          })
        : null,
    ]);
    const eligible =
      !!freelancerProfile &&
      isEligibleToBid(
        { ...freelancerProfile, skillCount: freelancerProfile._count.skills },
        actor.emailVerified,
      );
    const deadlinePassed =
      !!job.proposalDeadline &&
      job.proposalDeadline.toISOString().slice(0, 10) < new Date().toISOString().slice(0, 10);
    viewerState = {
      proposal: ownProposal,
      saved: !!saved,
      invitation: invitation ?? null,
      canApply:
        job.status === 'PUBLISHED' &&
        !deadlinePassed &&
        !ownProposal &&
        actor.isFreelancer &&
        eligible,
      applyBlockedReason: !actor.isFreelancer
        ? 'not-freelancer'
        : !eligible
          ? 'profile-incomplete'
          : ownProposal
            ? 'already-applied'
            : job.status !== 'PUBLISHED' || deadlinePassed
              ? 'not-accepting'
              : null,
    };
  }

  const summary = toJobSummary(job);
  return {
    ...summary,
    description: job.description,
    isOwner,
    client: {
      ...summary.client,
      companySize: job.client.clientProfile?.companySize ?? null,
      memberSince: job.client.createdAt,
    },
    // Attachment names are shown only to signed-in viewers; downloads are separately authorized.
    attachments: actor
      ? job.attachments
          .filter((a) => a.file.status === 'CLEAN')
          .map((a) => ({
            id: a.file.id,
            name: a.file.originalName,
            type: a.file.detectedType,
            sizeBytes: a.file.sizeBytes.toString(),
            url: `/api/v1/files/${a.file.id}/download`,
          }))
      : [],
    attachmentCount: job.attachments.length,
    viewer: viewerState,
    // Owner-only editing payload.
    ...(isOwner
      ? {
          owner: {
            skillIds: job.skills.map((s) => s.skill.id),
            attachmentFileIds: job.attachments.map((a) => a.file.id),
          },
        }
      : {}),
  };
}

const POSTED_WINDOWS: Record<string, number> = { '24h': 1, '3d': 3, '7d': 7, '30d': 30 };

export async function searchJobs(_viewer: Viewer, query: JobSearchQuery) {
  const where: Prisma.JobWhereInput = { ...publicJobWhere(), status: 'PUBLISHED' };
  if (query.category) where.category = { slug: query.category };
  if (query.skills.length) where.skills = { some: { skill: { slug: { in: query.skills } } } };
  if (query.type) where.projectType = query.type;
  if (query.experience) where.experienceLevel = query.experience;
  if (query.posted)
    where.publishedAt = {
      gte: new Date(Date.now() - (POSTED_WINDOWS[query.posted] ?? 30) * 86_400_000),
    };
  // Budget filters are expressed in major units of INR for readable URLs; compared as minor units.
  if (query.budgetMin !== undefined) {
    const min = BigInt(query.budgetMin) * 100n;
    where.OR = [{ budgetMaxMinor: { gte: min } }, { hourlyRateMaxMinor: { gte: min } }];
  }
  if (query.budgetMax !== undefined) {
    const max = BigInt(query.budgetMax) * 100n;
    where.AND = [
      {
        OR: [
          { budgetMinMinor: { lte: max } },
          { budgetMinMinor: null, budgetMaxMinor: { lte: max } },
          { hourlyRateMinMinor: { lte: max } },
        ],
      },
    ];
  }

  let rankedIds: string[] | null = null;
  if (query.q) {
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM jobs
       WHERE status = 'PUBLISHED' AND visibility = 'PUBLIC' AND moderation_state = 'ACTIVE'
         AND search_vector @@ websearch_to_tsquery('english', ${query.q})
       ORDER BY ts_rank_cd(search_vector, websearch_to_tsquery('english', ${query.q})) DESC, published_at DESC
       LIMIT ${MAX_SEARCH_IDS}`;
    rankedIds = rows.map((r) => r.id);
    where.id = { in: rankedIds };
  }

  const orderBy: Prisma.JobOrderByWithRelationInput[] =
    query.sort === 'budget_high'
      ? [
          { budgetMaxMinor: { sort: 'desc', nulls: 'last' } },
          { hourlyRateMaxMinor: { sort: 'desc', nulls: 'last' } },
          { publishedAt: 'desc' },
        ]
      : query.sort === 'budget_low'
        ? [
            { budgetMinMinor: { sort: 'asc', nulls: 'last' } },
            { hourlyRateMinMinor: { sort: 'asc', nulls: 'last' } },
            { publishedAt: 'desc' },
          ]
        : [{ publishedAt: 'desc' }, { id: 'asc' }];

  const useRelevance = query.sort === 'relevance' && rankedIds !== null;
  const [total, rows] = await Promise.all([
    prisma.job.count({ where }),
    useRelevance
      ? prisma.job.findMany({ where, select: jobSummarySelect })
      : prisma.job.findMany({
          where,
          orderBy,
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          select: jobSummarySelect,
        }),
  ]);

  let page = rows;
  if (useRelevance && rankedIds) {
    const rank = new Map(rankedIds.map((id, i) => [id, i]));
    page = [...rows]
      .sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0))
      .slice((query.page - 1) * query.pageSize, query.page * query.pageSize);
  }
  return { items: page.map(toJobSummary), page: query.page, pageSize: query.pageSize, total };
}

const MY_JOB_STATUS: Record<string, JobStatus[] | undefined> = {
  draft: ['DRAFT'],
  open: ['PUBLISHED', 'PAUSED'],
  active: ['AWARDED', 'IN_PROGRESS'],
  closed: ['COMPLETED', 'CANCELLED', 'CLOSED'],
  all: undefined,
};

export async function listMyJobs(actor: Actor, query: z.infer<typeof myJobsQuery>) {
  const statuses = MY_JOB_STATUS[query.status];
  const where: Prisma.JobWhereInput = {
    clientId: actor.userId,
    ...(statuses ? { status: { in: statuses } } : {}),
  };
  const [total, rows, counts] = await Promise.all([
    prisma.job.count({ where }),
    prisma.job.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: { ...jobSummarySelect, moderationState: true, updatedAt: true },
    }),
    prisma.job.groupBy({
      by: ['status'],
      where: { clientId: actor.userId },
      _count: { _all: true },
    }),
  ]);
  const shortlisted = await withUserContext(actor.userId, (tx) =>
    tx.proposal.groupBy({
      by: ['jobId'],
      where: { jobId: { in: rows.map((r) => r.id) }, status: 'SHORTLISTED' },
      _count: { _all: true },
    }),
  );
  const shortlistBy = new Map(shortlisted.map((s) => [s.jobId, s._count._all]));
  return {
    items: rows.map((r) => ({
      ...toJobSummary(r),
      moderationState: r.moderationState,
      updatedAt: r.updatedAt,
      shortlistedCount: shortlistBy.get(r.id) ?? 0,
    })),
    page: query.page,
    pageSize: query.pageSize,
    total,
    statusCounts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
  };
}

// ----------------------------------------------------------------------------- saved jobs

export async function saveJob(actor: Actor, jobId: string) {
  const job = await prisma.job.findFirst({
    where: { id: jobId, ...publicJobWhere() },
    select: { id: true },
  });
  if (!job) throw errors.notFound('job');
  await prisma.savedJob.upsert({
    where: { userId_jobId: { userId: actor.userId, jobId } },
    create: { userId: actor.userId, jobId },
    update: {},
  });
}

export async function unsaveJob(actor: Actor, jobId: string) {
  await prisma.savedJob.deleteMany({ where: { userId: actor.userId, jobId } });
}

export async function listSavedJobs(actor: Actor, page: number, pageSize: number) {
  const where = { userId: actor.userId, job: publicJobWhere() };
  const [total, rows] = await Promise.all([
    prisma.savedJob.count({ where }),
    prisma.savedJob.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { createdAt: true, job: { select: jobSummarySelect } },
    }),
  ]);
  return {
    items: rows.map((r) => ({ ...toJobSummary(r.job), savedAt: r.createdAt })),
    page,
    pageSize,
    total,
  };
}

// ----------------------------------------------------------------------------- invitations

export async function inviteFreelancer(
  actor: Actor,
  jobId: string,
  freelancerId: string,
  message: string,
) {
  if (freelancerId === actor.userId)
    throw errors.validation([{ path: 'freelancerId', message: 'You cannot invite yourself.' }]);
  let notification: CreatedNotification | null = null;
  // Runs under the client's RLS context: notifications may only be inserted with a context set.
  const invitation = await withUserContext(actor.userId, async (tx) => {
    const job = await lockOwnedJob(tx, actor, jobId);
    if (job.status !== 'PUBLISHED')
      throw errors.invalidTransition('Only published jobs accept invitations.');
    const freelancer = await tx.freelancerProfile.findUnique({
      where: { userId: freelancerId },
      select: { visibility: true, user: { select: { status: true, emailVerified: true } } },
    });
    if (
      !freelancer ||
      freelancer.visibility === 'HIDDEN' ||
      freelancer.user.status !== 'ACTIVE' ||
      !freelancer.user.emailVerified
    ) {
      throw errors.notFound('freelancer');
    }
    const blocked = await tx.userBlock.findFirst({
      where: {
        OR: [
          { blockerId: actor.userId, blockedId: freelancerId },
          { blockerId: freelancerId, blockedId: actor.userId },
        ],
      },
    });
    if (blocked) throw errors.forbidden('You cannot invite this freelancer.');
    const created = await tx.jobInvitation.create({
      data: { jobId, clientId: actor.userId, freelancerId, message },
      select: { id: true, status: true, createdAt: true },
    });
    notification = await createNotification(tx, {
      userId: freelancerId,
      type: 'JOB_INVITATION',
      title: `You were invited to apply to "${job.title}"`,
      body: message.slice(0, 200),
      link: `/jobs/${jobId}`,
      dedupeKey: `invitation:${created.id}`,
    });
    return created;
  });
  publishNotifications([notification]);
  return invitation;
}

export async function listMyInvitations(actor: Actor) {
  const rows = await prisma.jobInvitation.findMany({
    where: { freelancerId: actor.userId, job: { moderationState: 'ACTIVE' } },
    orderBy: { createdAt: 'desc' },
    take: 100,
    select: {
      id: true,
      status: true,
      message: true,
      createdAt: true,
      job: { select: jobSummarySelect },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    message: r.message,
    createdAt: r.createdAt,
    job: toJobSummary(r.job),
  }));
}

export async function listJobInvitations(actor: Actor, jobId: string) {
  const job = await prisma.job.findFirst({
    where: { id: jobId, clientId: actor.userId },
    select: { id: true },
  });
  if (!job) throw errors.notFound('job');
  return prisma.jobInvitation.findMany({
    where: { jobId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      status: true,
      createdAt: true,
      respondedAt: true,
      freelancer: {
        select: { id: true, name: true, freelancerProfile: { select: { headline: true } } },
      },
    },
  });
}

export async function respondToInvitation(
  actor: Actor,
  id: string,
  response: 'accept' | 'decline',
) {
  const updated = await prisma.jobInvitation.updateMany({
    where: { id, freelancerId: actor.userId, status: 'PENDING' },
    data: { status: response === 'accept' ? 'ACCEPTED' : 'DECLINED', respondedAt: new Date() },
  });
  if (updated.count === 0) throw errors.notFound('invitation');
  const invitation = await prisma.jobInvitation.findUniqueOrThrow({
    where: { id },
    select: { jobId: true, status: true },
  });
  return invitation;
}
