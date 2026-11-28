import { createHash } from 'node:crypto';
import {
  findTransition,
  isEligibleToBid,
  PROPOSAL_EDITABLE_STATES,
  proposalMachine,
  type AwardInput,
  type ProposalInput,
  type ProposalStatus,
} from '@devlance/shared';
import type { Prisma, Tx } from '../../db/client.js';
import { prisma } from '../../db/client.js';
import { withUserContext } from '../../db/context.js';
import type { Actor } from '../../http/context.js';
import { errors } from '../../http/errors.js';
import {
  createNotification,
  publishNotifications,
  type CreatedNotification,
} from '../../services/notifications.js';
import { recordSecurityEvent, SecurityEventType } from '../../services/security-events.js';
import { getSetting } from '../../services/settings.js';
import { assertAttachableFiles } from '../files/files.service.js';

/** Identical cover letters sent this many times within 24 hours are treated as spam. */
const DUPLICATE_COVER_LETTER_LIMIT = 5;
/** Links in a cover letter beyond this are rejected (common spam pattern). */
const MAX_LINKS_IN_COVER_LETTER = 5;
const DAY_MS = 86_400_000;

const big = (v: string | null) => (v === null ? null : BigInt(v));
const str = (v: bigint | null) => (v === null ? null : v.toString());

function coverLetterHash(text: string): string {
  return createHash('sha256').update(text.toLowerCase().replace(/\s+/g, ' ').trim()).digest('hex');
}

interface JobLock {
  id: string;
  client_id: string;
  status: string;
  project_type: 'FIXED' | 'HOURLY';
  currency: string;
  title: string;
  visibility: string;
  moderation_state: string;
  proposal_deadline: Date | null;
}

async function lockJob(tx: Tx, jobId: string): Promise<JobLock | null> {
  const rows = await tx.$queryRaw<JobLock[]>`
    SELECT id, client_id, status, project_type, currency, title, visibility, moderation_state, proposal_deadline
      FROM jobs WHERE id = ${jobId}::uuid FOR UPDATE`;
  return rows[0] ?? null;
}

function validateMoney(projectType: 'FIXED' | 'HOURLY', input: ProposalInput) {
  if (projectType === 'FIXED') {
    if (!input.amountMinor || BigInt(input.amountMinor) <= 0n) {
      throw errors.validation([{ path: 'amountMinor', message: 'Enter your fixed price' }]);
    }
    if (input.milestones.length) {
      const sum = input.milestones.reduce((acc, m) => acc + BigInt(m.amountMinor), 0n);
      if (sum !== BigInt(input.amountMinor)) {
        throw errors.validation([
          { path: 'milestones', message: 'Milestone amounts must add up to your total price' },
        ]);
      }
    }
  } else {
    if (!input.hourlyRateMinor || BigInt(input.hourlyRateMinor) <= 0n) {
      throw errors.validation([{ path: 'hourlyRateMinor', message: 'Enter your hourly rate' }]);
    }
    if (input.milestones.length) {
      throw errors.validation([
        { path: 'milestones', message: 'Milestones apply to fixed-price jobs only' },
      ]);
    }
  }
}

async function assertOwnPortfolio(tx: Tx, userId: string, ids: string[]) {
  if (!ids.length) return;
  const count = await tx.portfolioProject.count({ where: { id: { in: ids }, userId } });
  if (count !== new Set(ids).size)
    throw errors.validation([
      { path: 'portfolioProjectIds', message: 'Unknown portfolio project' },
    ]);
}

function proposalData(projectType: 'FIXED' | 'HOURLY', input: ProposalInput) {
  return {
    coverLetter: input.coverLetter,
    coverLetterHash: coverLetterHash(input.coverLetter),
    approach: input.approach,
    amountMinor: projectType === 'FIXED' ? big(input.amountMinor) : null,
    hourlyRateMinor: projectType === 'HOURLY' ? big(input.hourlyRateMinor) : null,
    estimatedHours: projectType === 'HOURLY' ? input.estimatedHours : null,
    deliveryDays: input.deliveryDays,
    portfolioProjectIds: input.portfolioProjectIds,
  };
}

export async function submitProposal(
  actor: Actor,
  jobId: string,
  input: ProposalInput,
  meta: { ip: string | null; requestId: string },
) {
  // Eligibility (owner decision A9) — checked server-side regardless of what the UI shows.
  const profile = await prisma.freelancerProfile.findUnique({
    where: { userId: actor.userId },
    select: {
      headline: true,
      bio: true,
      primaryCategoryId: true,
      country: true,
      availability: true,
      _count: { select: { skills: true } },
    },
  });
  if (
    !profile ||
    !isEligibleToBid({ ...profile, skillCount: profile._count.skills }, actor.emailVerified)
  ) {
    throw errors.profileIncomplete();
  }

  const links = input.coverLetter.match(/https?:\/\//gi)?.length ?? 0;
  if (links > MAX_LINKS_IN_COVER_LETTER) {
    throw errors.validation([
      {
        path: 'coverLetter',
        message: 'Too many links. Reference your portfolio projects instead.',
      },
    ]);
  }

  const dailyLimit = await getSetting('proposals.dailyLimit');
  const since = new Date(Date.now() - DAY_MS);
  const hash = coverLetterHash(input.coverLetter);

  let notification: CreatedNotification | null = null;
  const proposal = await withUserContext(actor.userId, async (tx) => {
    const [recent, duplicates] = await Promise.all([
      tx.proposal.count({ where: { freelancerId: actor.userId, createdAt: { gte: since } } }),
      tx.proposal.count({
        where: { freelancerId: actor.userId, coverLetterHash: hash, createdAt: { gte: since } },
      }),
    ]);
    if (recent >= dailyLimit) {
      throw errors.limitReached(`You can submit up to ${dailyLimit} proposals in 24 hours.`);
    }
    if (duplicates >= DUPLICATE_COVER_LETTER_LIMIT) {
      void recordSecurityEvent({
        type: SecurityEventType.SPAM_SUSPECTED,
        userId: actor.userId,
        ip: meta.ip,
        requestId: meta.requestId,
        metadata: { reason: 'duplicate-cover-letter' },
      });
      throw errors.limitReached(
        'This cover letter has been sent many times today. Tailor it to the job.',
      );
    }

    const job = await lockJob(tx, jobId);
    if (!job || job.moderation_state !== 'ACTIVE') throw errors.notFound('job');
    if (job.client_id === actor.userId)
      throw errors.forbidden('You cannot submit a proposal to your own job.');
    if (job.visibility === 'INVITE_ONLY') {
      const invited = await tx.jobInvitation.count({
        where: { jobId, freelancerId: actor.userId },
      });
      if (!invited) throw errors.notFound('job');
    }
    if (job.status !== 'PUBLISHED')
      throw errors.invalidTransition('This job is not accepting proposals.');
    if (
      job.proposal_deadline &&
      job.proposal_deadline.toISOString().slice(0, 10) < new Date().toISOString().slice(0, 10)
    ) {
      throw errors.invalidTransition('The proposal deadline has passed.');
    }
    const blocked = await tx.userBlock.count({
      where: {
        OR: [
          { blockerId: job.client_id, blockedId: actor.userId },
          { blockerId: actor.userId, blockedId: job.client_id },
        ],
      },
    });
    if (blocked) throw errors.forbidden('You cannot submit a proposal to this job.');

    validateMoney(job.project_type, input);
    await assertOwnPortfolio(tx, actor.userId, input.portfolioProjectIds);
    await assertAttachableFiles(tx, actor.userId, input.attachmentFileIds, 'PROPOSAL_ATTACHMENT');

    const created = await tx.proposal.create({
      data: {
        ...proposalData(job.project_type, input),
        jobId,
        freelancerId: actor.userId,
        currency: job.currency,
        milestones: {
          create: input.milestones.map((m, position) => ({
            title: m.title,
            amountMinor: BigInt(m.amountMinor),
            dueInDays: m.dueInDays,
            position,
          })),
        },
        attachments: { create: input.attachmentFileIds.map((fileId) => ({ fileId })) },
      },
      select: { id: true, status: true, createdAt: true },
    });
    await tx.job.update({ where: { id: jobId }, data: { proposalCount: { increment: 1 } } });
    await tx.jobInvitation.updateMany({
      where: { jobId, freelancerId: actor.userId, status: 'PENDING' },
      data: { status: 'ACCEPTED', respondedAt: new Date() },
    });
    notification = await createNotification(tx, {
      userId: job.client_id,
      type: 'PROPOSAL_RECEIVED',
      title: `New proposal for "${job.title}"`,
      body: `${actor.name} submitted a proposal.`,
      link: `/app/client/jobs/${jobId}/proposals/${created.id}`,
      dedupeKey: `proposal-received:${created.id}`,
    });
    return created;
  });
  publishNotifications([notification]);
  return proposal;
}

const proposalDetailSelect = {
  id: true,
  jobId: true,
  freelancerId: true,
  coverLetter: true,
  approach: true,
  currency: true,
  amountMinor: true,
  hourlyRateMinor: true,
  estimatedHours: true,
  deliveryDays: true,
  portfolioProjectIds: true,
  status: true,
  statusChangedAt: true,
  createdAt: true,
  updatedAt: true,
  milestones: {
    orderBy: { position: 'asc' },
    select: { title: true, amountMinor: true, dueInDays: true },
  },
  attachments: {
    select: {
      file: { select: { id: true, originalName: true, detectedType: true, status: true } },
    },
  },
  contract: { select: { id: true, status: true } },
  job: {
    select: {
      id: true,
      title: true,
      clientId: true,
      projectType: true,
      status: true,
      currency: true,
      budgetMinMinor: true,
      budgetMaxMinor: true,
      hourlyRateMinMinor: true,
      hourlyRateMaxMinor: true,
    },
  },
  freelancer: {
    select: {
      id: true,
      name: true,
      freelancerProfile: {
        select: {
          headline: true,
          country: true,
          avatarFileId: true,
          hourlyRateMinor: true,
          availability: true,
          skills: { take: 8, select: { skill: { select: { name: true } } } },
        },
      },
    },
  },
} satisfies Prisma.ProposalSelect;

type ProposalRow = Prisma.ProposalGetPayload<{ select: typeof proposalDetailSelect }>;

function toProposalDto(p: ProposalRow, viewerId: string) {
  return {
    id: p.id,
    status: p.status,
    statusChangedAt: p.statusChangedAt,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    coverLetter: p.coverLetter,
    approach: p.approach,
    currency: p.currency,
    amountMinor: str(p.amountMinor),
    hourlyRateMinor: str(p.hourlyRateMinor),
    estimatedHours: p.estimatedHours,
    deliveryDays: p.deliveryDays,
    milestones: p.milestones.map((m) => ({ ...m, amountMinor: m.amountMinor.toString() })),
    attachments: p.attachments
      .filter((a) => a.file.status === 'CLEAN')
      .map((a) => ({
        id: a.file.id,
        name: a.file.originalName,
        type: a.file.detectedType,
        url: `/api/v1/files/${a.file.id}/download`,
      })),
    contract: p.contract,
    job: {
      id: p.job.id,
      title: p.job.title,
      status: p.job.status,
      projectType: p.job.projectType,
      currency: p.job.currency,
      budgetMinMinor: str(p.job.budgetMinMinor),
      budgetMaxMinor: str(p.job.budgetMaxMinor),
      hourlyRateMinMinor: str(p.job.hourlyRateMinMinor),
      hourlyRateMaxMinor: str(p.job.hourlyRateMaxMinor),
    },
    freelancer: {
      id: p.freelancer.id,
      name: p.freelancer.name,
      headline: p.freelancer.freelancerProfile?.headline ?? '',
      country: p.freelancer.freelancerProfile?.country ?? null,
      availability: p.freelancer.freelancerProfile?.availability ?? null,
      avatarUrl: p.freelancer.freelancerProfile?.avatarFileId
        ? `/api/v1/files/${p.freelancer.freelancerProfile.avatarFileId}/download`
        : null,
      skills: p.freelancer.freelancerProfile?.skills.map((s) => s.skill.name) ?? [],
    },
    portfolioProjectIds: p.portfolioProjectIds,
    viewerRole: p.freelancerId === viewerId ? ('freelancer' as const) : ('client' as const),
  };
}

export async function getProposal(actor: Actor, id: string) {
  return withUserContext(actor.userId, async (tx) => {
    // RLS restricts this to the proposal's author and the job's owner.
    const proposal = await tx.proposal.findUnique({ where: { id }, select: proposalDetailSelect });
    if (!proposal) throw errors.notFound('proposal');
    if (proposal.job.clientId === actor.userId && proposal.status === 'SUBMITTED') {
      await tx.proposal.update({
        where: { id },
        data: { status: 'UNDER_REVIEW', statusChangedAt: new Date() },
      });
      proposal.status = 'UNDER_REVIEW';
    }
    const portfolio = proposal.portfolioProjectIds.length
      ? await tx.portfolioProject.findMany({
          where: { id: { in: proposal.portfolioProjectIds }, userId: proposal.freelancerId },
          select: { id: true, title: true, techStack: true, liveUrl: true, repoUrl: true },
        })
      : [];
    return { ...toProposalDto(proposal, actor.userId), portfolio };
  });
}

const LIST_FILTERS: Record<string, ProposalStatus[] | undefined> = {
  all: undefined,
  active: ['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED'],
  shortlisted: ['SHORTLISTED'],
  rejected: ['REJECTED', 'WITHDRAWN'],
};

export async function listJobProposals(
  actor: Actor,
  jobId: string,
  filter: string,
  page: number,
  pageSize: number,
) {
  const job = await prisma.job.findFirst({
    where: { id: jobId, clientId: actor.userId },
    select: { id: true },
  });
  if (!job) throw errors.notFound('job');
  const statuses = LIST_FILTERS[filter];
  return withUserContext(actor.userId, async (tx) => {
    const where: Prisma.ProposalWhereInput = {
      jobId,
      ...(statuses ? { status: { in: statuses } } : {}),
    };
    const [total, rows, counts] = await Promise.all([
      tx.proposal.count({ where }),
      tx.proposal.findMany({
        where,
        orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: proposalDetailSelect,
      }),
      tx.proposal.groupBy({ by: ['status'], where: { jobId }, _count: { _all: true } }),
    ]);
    return {
      items: rows.map((p) => toProposalDto(p, actor.userId)),
      page,
      pageSize,
      total,
      statusCounts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
    };
  });
}

export async function listMyProposals(
  actor: Actor,
  filter: string,
  page: number,
  pageSize: number,
) {
  const statuses = LIST_FILTERS[filter];
  return withUserContext(actor.userId, async (tx) => {
    const where: Prisma.ProposalWhereInput = {
      freelancerId: actor.userId,
      ...(statuses ? { status: { in: statuses } } : {}),
    };
    const [total, rows] = await Promise.all([
      tx.proposal.count({ where }),
      tx.proposal.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: proposalDetailSelect,
      }),
    ]);
    return { items: rows.map((p) => toProposalDto(p, actor.userId)), page, pageSize, total };
  });
}

export async function updateProposal(actor: Actor, id: string, input: ProposalInput) {
  return withUserContext(actor.userId, async (tx) => {
    const proposal = await tx.proposal.findFirst({
      where: { id, freelancerId: actor.userId },
      select: { id: true, status: true, job: { select: { projectType: true } } },
    });
    if (!proposal) throw errors.notFound('proposal');
    if (!PROPOSAL_EDITABLE_STATES.includes(proposal.status)) {
      throw errors.invalidTransition(
        'Proposals can only be edited before the client reviews them.',
      );
    }
    validateMoney(proposal.job.projectType, input);
    await assertOwnPortfolio(tx, actor.userId, input.portfolioProjectIds);
    await assertAttachableFiles(tx, actor.userId, input.attachmentFileIds, 'PROPOSAL_ATTACHMENT');
    await tx.proposalMilestone.deleteMany({ where: { proposalId: id } });
    await tx.proposalAttachment.deleteMany({ where: { proposalId: id } });
    await tx.proposal.update({
      where: { id },
      data: {
        ...proposalData(proposal.job.projectType, input),
        milestones: {
          create: input.milestones.map((m, position) => ({
            title: m.title,
            amountMinor: BigInt(m.amountMinor),
            dueInDays: m.dueInDays,
            position,
          })),
        },
        attachments: { create: input.attachmentFileIds.map((fileId) => ({ fileId })) },
      },
    });
    return { id };
  });
}

/** Status changes driven by the freelancer (withdraw) or the job owner (shortlist, reject). */
export async function changeProposalStatus(
  actor: Actor,
  id: string,
  action: 'withdraw' | 'shortlist' | 'reject',
) {
  let notification: CreatedNotification | null = null;
  const result = await withUserContext(actor.userId, async (tx) => {
    const rows = await tx.$queryRaw<
      { id: string; status: ProposalStatus; freelancer_id: string; job_id: string }[]
    >`
      SELECT id, status, freelancer_id, job_id FROM proposals WHERE id = ${id}::uuid FOR UPDATE`;
    const proposal = rows[0];
    if (!proposal) throw errors.notFound('proposal');
    const job = await tx.job.findUniqueOrThrow({
      where: { id: proposal.job_id },
      select: { clientId: true, title: true },
    });
    const isFreelancer = proposal.freelancer_id === actor.userId;
    const isClient = job.clientId === actor.userId;
    const role = action === 'withdraw' ? 'freelancer' : 'client';
    if ((role === 'freelancer' && !isFreelancer) || (role === 'client' && !isClient))
      throw errors.notFound('proposal');

    const transition = findTransition(proposalMachine, action, proposal.status);
    if (!transition || transition.actor !== role) throw errors.invalidTransition();
    if (action === 'withdraw') {
      const pendingOffer = await tx.contract.count({
        where: { proposalId: id, status: 'PENDING_ACCEPTANCE' },
      });
      if (pendingOffer)
        throw errors.invalidTransition('Respond to the contract offer instead of withdrawing.');
    }
    if (action === 'reject') {
      const pendingOffer = await tx.contract.count({
        where: { proposalId: id, status: 'PENDING_ACCEPTANCE' },
      });
      if (pendingOffer) throw errors.invalidTransition('Withdraw the contract offer first.');
    }
    await tx.proposal.update({
      where: { id },
      data: { status: transition.to, statusChangedAt: new Date() },
    });

    if (action === 'shortlist' || action === 'reject') {
      notification = await createNotification(tx, {
        userId: proposal.freelancer_id,
        type: action === 'shortlist' ? 'PROPOSAL_SHORTLISTED' : 'PROPOSAL_REJECTED',
        title:
          action === 'shortlist'
            ? `You were shortlisted for "${job.title}"`
            : `Update on your proposal for "${job.title}"`,
        body:
          action === 'shortlist'
            ? 'The client added your proposal to their shortlist.'
            : 'The client has decided not to move forward with your proposal.',
        link: `/app/proposals/${id}`,
        dedupeKey: `proposal-${action}:${id}`,
      });
    }
    return { id, status: transition.to };
  });
  publishNotifications([notification]);
  return result;
}

/**
 * Award (docs/architecture.md §5.3): one transaction, job row locked, contract created with the
 * amount copied from the proposal on the server. The partial unique index on contracts(job_id)
 * guarantees a single live contract even under concurrent requests.
 */
export async function awardProposal(actor: Actor, proposalId: string, input: AwardInput) {
  let notification: CreatedNotification | null = null;
  const contract = await withUserContext(
    actor.userId,
    async (tx) => {
      const proposal = await tx.proposal.findUnique({
        where: { id: proposalId },
        select: {
          id: true,
          jobId: true,
          freelancerId: true,
          status: true,
          amountMinor: true,
          hourlyRateMinor: true,
          estimatedHours: true,
          currency: true,
        },
      });
      if (!proposal) throw errors.notFound('proposal');
      const job = await lockJob(tx, proposal.jobId);
      if (!job || job.client_id !== actor.userId) throw errors.notFound('proposal');
      if (!['PUBLISHED', 'PAUSED'].includes(job.status))
        throw errors.invalidTransition('This job can no longer be awarded.');
      // Re-read the proposal under a row lock so a concurrent withdrawal cannot slip in.
      const [locked] = await tx.$queryRaw<{ status: ProposalStatus }[]>`
        SELECT status FROM proposals WHERE id = ${proposalId}::uuid FOR UPDATE`;
      if (!locked || !['SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED'].includes(locked.status)) {
        throw errors.invalidTransition('This proposal can no longer be accepted.');
      }
      const freelancer = await tx.user.findUnique({
        where: { id: proposal.freelancerId },
        select: { status: true },
      });
      if (freelancer?.status !== 'ACTIVE')
        throw errors.invalidTransition('This freelancer is not available.');

      if (job.project_type === 'FIXED' && input.milestones.length) {
        const sum = input.milestones.reduce((acc, m) => acc + BigInt(m.amountMinor), 0n);
        if (sum !== proposal.amountMinor) {
          throw errors.validation([
            { path: 'milestones', message: 'Milestone amounts must add up to the agreed price' },
          ]);
        }
      }
      if (job.project_type === 'HOURLY' && input.milestones.length) {
        throw errors.validation([
          { path: 'milestones', message: 'Milestones apply to fixed-price contracts only' },
        ]);
      }
      if (input.expectedEndDate && input.expectedEndDate < input.startDate) {
        throw errors.validation([
          { path: 'expectedEndDate', message: 'End date must be after the start date' },
        ]);
      }

      const created = await tx.contract.create({
        data: {
          jobId: job.id,
          proposalId: proposal.id,
          clientId: actor.userId,
          freelancerId: proposal.freelancerId,
          title: job.title,
          scope: input.scope,
          projectType: job.project_type,
          currency: proposal.currency,
          amountMinor: proposal.amountMinor,
          hourlyRateMinor: proposal.hourlyRateMinor,
          estimatedHours: proposal.estimatedHours,
          startDate: new Date(input.startDate),
          expectedEndDate: input.expectedEndDate ? new Date(input.expectedEndDate) : null,
          milestones: {
            create: input.milestones.map((m, position) => ({
              title: m.title,
              description: m.description,
              amountMinor: BigInt(m.amountMinor),
              dueDate: m.dueDate ? new Date(m.dueDate) : null,
              position,
            })),
          },
          events: { create: { actorId: actor.userId, type: 'contract.offered', data: {} } },
        },
        select: { id: true, status: true },
      });
      await tx.job.update({ where: { id: job.id }, data: { status: 'AWARDED' } });
      notification = await createNotification(tx, {
        userId: proposal.freelancerId,
        type: 'CONTRACT_OFFERED',
        title: `Contract offer for "${job.title}"`,
        body: 'Review the terms and accept or decline the offer.',
        link: `/app/contracts/${created.id}`,
        dedupeKey: `contract-offered:${created.id}`,
      });
      return created;
    },
    { timeoutMs: 15_000 },
  );
  publishNotifications([notification]);
  return contract;
}
