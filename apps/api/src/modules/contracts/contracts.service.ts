import {
  CONTRACT_LIVE_STATES,
  contractMachine,
  findTransition,
  type ContractAction,
  type ContractStatus,
  type NotificationType,
} from '@devlance/shared';
import type { z } from 'zod';
import type { deliverableSchema, milestoneSchema } from '@devlance/shared';
import type { Prisma, Tx } from '../../db/client.js';
import { withUserContext } from '../../db/context.js';
import type { Actor } from '../../http/context.js';
import { errors } from '../../http/errors.js';
import {
  createNotification,
  publishNotifications,
  type CreatedNotification,
} from '../../services/notifications.js';
import { assertAttachableFiles } from '../files/files.service.js';

/** Reviews may be written for this long after completion; then both are revealed regardless. */
export const REVIEW_WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;

const str = (v: bigint | null) => (v === null ? null : v.toString());
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

interface LockedContract {
  id: string;
  job_id: string;
  proposal_id: string;
  client_id: string;
  freelancer_id: string;
  title: string;
  status: ContractStatus;
  project_type: 'FIXED' | 'HOURLY';
}

/** Locks a contract the actor participates in (RLS hides all others) for the transaction. */
async function lockContract(
  tx: Tx,
  actor: Actor,
  id: string,
): Promise<LockedContract & { role: 'client' | 'freelancer' }> {
  const rows = await tx.$queryRaw<LockedContract[]>`
    SELECT id, job_id, proposal_id, client_id, freelancer_id, title, status, project_type
      FROM contracts WHERE id = ${id}::uuid FOR UPDATE`;
  const contract = rows[0];
  if (!contract) throw errors.notFound('contract');
  const role =
    contract.client_id === actor.userId
      ? 'client'
      : contract.freelancer_id === actor.userId
        ? 'freelancer'
        : null;
  if (!role) throw errors.notFound('contract');
  return { ...contract, role };
}

function requireTransition(
  contract: { status: ContractStatus; role: 'client' | 'freelancer' },
  action: ContractAction,
) {
  const transition = findTransition(contractMachine, action, contract.status);
  if (!transition) throw errors.invalidTransition();
  if (transition.actor !== 'participant' && transition.actor !== contract.role)
    throw errors.forbidden();
  return transition;
}

async function event(
  tx: Tx,
  contractId: string,
  actorId: string,
  type: string,
  data: Record<string, string | null> = {},
) {
  await tx.contractEvent.create({ data: { contractId, actorId, type, data } });
}

function notifyOther(
  tx: Tx,
  contract: LockedContract,
  actor: Actor,
  type: NotificationType,
  title: string,
  body: string,
  key: string,
) {
  const other = contract.client_id === actor.userId ? contract.freelancer_id : contract.client_id;
  return createNotification(tx, {
    userId: other,
    type,
    title,
    body,
    link: `/app/contracts/${contract.id}`,
    dedupeKey: key,
  });
}

// ----------------------------------------------------------------------------- reads

const contractSelect = {
  id: true,
  jobId: true,
  proposalId: true,
  title: true,
  scope: true,
  projectType: true,
  currency: true,
  amountMinor: true,
  hourlyRateMinor: true,
  estimatedHours: true,
  startDate: true,
  expectedEndDate: true,
  status: true,
  acceptedAt: true,
  completedAt: true,
  cancelledAt: true,
  cancelReason: true,
  createdAt: true,
  client: {
    select: {
      id: true,
      name: true,
      clientProfile: { select: { displayName: true, companyName: true } },
    },
  },
  freelancer: {
    select: { id: true, name: true, freelancerProfile: { select: { headline: true } } },
  },
} satisfies Prisma.ContractSelect;

type ContractRow = Prisma.ContractGetPayload<{ select: typeof contractSelect }>;

function toContractSummary(c: ContractRow, viewerId: string) {
  return {
    id: c.id,
    jobId: c.jobId,
    proposalId: c.proposalId,
    title: c.title,
    projectType: c.projectType,
    currency: c.currency,
    amountMinor: str(c.amountMinor),
    hourlyRateMinor: str(c.hourlyRateMinor),
    estimatedHours: c.estimatedHours,
    startDate: day(c.startDate),
    expectedEndDate: day(c.expectedEndDate),
    status: c.status,
    acceptedAt: c.acceptedAt,
    completedAt: c.completedAt,
    cancelledAt: c.cancelledAt,
    createdAt: c.createdAt,
    viewerRole: c.client.id === viewerId ? ('client' as const) : ('freelancer' as const),
    client: {
      id: c.client.id,
      name: c.client.clientProfile?.displayName ?? c.client.name,
      companyName: c.client.clientProfile?.companyName ?? null,
    },
    freelancer: {
      id: c.freelancer.id,
      name: c.freelancer.name,
      headline: c.freelancer.freelancerProfile?.headline ?? '',
    },
  };
}

const LIST_FILTERS: Record<string, ContractStatus[] | undefined> = {
  all: undefined,
  pending: ['PENDING_ACCEPTANCE'],
  active: [...CONTRACT_LIVE_STATES],
  completed: ['COMPLETED'],
  cancelled: ['CANCELLED'],
};

export async function listContracts(actor: Actor, filter: string, page: number, pageSize: number) {
  return withUserContext(actor.userId, async (tx) => {
    const statuses = LIST_FILTERS[filter];
    const where: Prisma.ContractWhereInput = {
      OR: [{ clientId: actor.userId }, { freelancerId: actor.userId }],
      ...(statuses ? { status: { in: statuses } } : {}),
    };
    const [total, rows] = await Promise.all([
      tx.contract.count({ where }),
      tx.contract.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: contractSelect,
      }),
    ]);
    return { items: rows.map((c) => toContractSummary(c, actor.userId)), page, pageSize, total };
  });
}

export async function getContract(actor: Actor, id: string) {
  return withUserContext(actor.userId, async (tx) => {
    const c = await tx.contract.findUnique({
      where: { id },
      select: {
        ...contractSelect,
        milestones: { orderBy: { position: 'asc' } },
        deliverables: {
          orderBy: { createdAt: 'desc' },
          include: {
            files: {
              select: {
                file: {
                  select: {
                    id: true,
                    originalName: true,
                    detectedType: true,
                    status: true,
                    sizeBytes: true,
                  },
                },
              },
            },
          },
        },
        events: {
          orderBy: { createdAt: 'asc' },
          select: { id: true, type: true, data: true, createdAt: true, actorId: true },
        },
        reviews: {
          select: {
            id: true,
            reviewerId: true,
            rating: true,
            body: true,
            publishedAt: true,
            createdAt: true,
          },
        },
      },
    });
    if (!c) throw errors.notFound('contract');
    const reviewDeadline = c.completedAt
      ? new Date(c.completedAt.getTime() + REVIEW_WINDOW_DAYS * DAY_MS)
      : null;
    const ownReview = c.reviews.find((r) => r.reviewerId === actor.userId) ?? null;
    // Double-blind: the counterparty's review is only visible once published.
    const otherReview =
      c.reviews.find((r) => r.reviewerId !== actor.userId && r.publishedAt) ?? null;
    return {
      ...toContractSummary(c, actor.userId),
      scope: c.scope,
      cancelReason: c.cancelReason,
      milestones: c.milestones.map((m) => ({
        id: m.id,
        title: m.title,
        description: m.description,
        amountMinor: m.amountMinor.toString(),
        dueDate: day(m.dueDate),
        status: m.status,
        approvedAt: m.approvedAt,
      })),
      deliverables: c.deliverables.map((d) => ({
        id: d.id,
        milestoneId: d.milestoneId,
        note: d.note,
        status: d.status,
        reviewNote: d.reviewNote,
        reviewedAt: d.reviewedAt,
        createdAt: d.createdAt,
        files: d.files
          .filter((f) => f.file.status === 'CLEAN')
          .map((f) => ({
            id: f.file.id,
            name: f.file.originalName,
            type: f.file.detectedType,
            sizeBytes: f.file.sizeBytes.toString(),
            url: `/api/v1/files/${f.file.id}/download`,
          })),
      })),
      timeline: c.events,
      review: {
        canReview:
          c.status === 'COMPLETED' && !ownReview && !!reviewDeadline && reviewDeadline > new Date(),
        deadline: reviewDeadline,
        own: ownReview
          ? {
              rating: ownReview.rating,
              body: ownReview.body,
              createdAt: ownReview.createdAt,
              published: !!ownReview.publishedAt,
            }
          : null,
        counterparty: otherReview
          ? {
              rating: otherReview.rating,
              body: otherReview.body,
              publishedAt: otherReview.publishedAt,
            }
          : null,
      },
    };
  });
}

// ----------------------------------------------------------------------------- transitions

type Collected = (CreatedNotification | null)[];

async function run<T>(actor: Actor, fn: (tx: Tx, notes: Collected) => Promise<T>): Promise<T> {
  const notes: Collected = [];
  const result = await withUserContext(actor.userId, (tx) => fn(tx, notes), { timeoutMs: 15_000 });
  publishNotifications(notes);
  return result;
}

export function acceptOffer(actor: Actor, id: string) {
  return run(actor, async (tx, notes) => {
    const contract = await lockContract(tx, actor, id);
    const t = requireTransition(contract, 'accept');
    const now = new Date();
    await tx.contract.update({ where: { id }, data: { status: t.to, acceptedAt: now } });
    await tx.proposal.update({
      where: { id: contract.proposal_id },
      data: { status: 'ACCEPTED', statusChangedAt: now },
    });
    await tx.job.update({ where: { id: contract.job_id }, data: { status: 'IN_PROGRESS' } });
    // Other open proposals on the job are rejected by a narrowly scoped SECURITY DEFINER function,
    // because the freelancer cannot (and must not) see them directly.
    const rejected = await tx.$queryRaw<{ system_reject_other_open_proposals: string }[]>`
      SELECT system_reject_other_open_proposals(${contract.job_id}::uuid, ${contract.proposal_id}::uuid)`;
    for (const row of rejected) {
      notes.push(
        await createNotification(tx, {
          userId: row.system_reject_other_open_proposals,
          type: 'PROPOSAL_REJECTED',
          title: `"${contract.title}" has been filled`,
          body: 'The client hired another freelancer for this job.',
          link: '/app/proposals',
          dedupeKey: `job-filled:${contract.job_id}`,
        }),
      );
    }
    await event(tx, id, actor.userId, 'contract.accepted');
    notes.push(
      await notifyOther(
        tx,
        contract,
        actor,
        'PROPOSAL_ACCEPTED',
        `${actor.name} accepted the contract`,
        `"${contract.title}" is now active.`,
        `contract-accepted:${id}`,
      ),
    );
    return { id, status: t.to };
  });
}

export function declineOrWithdrawOffer(
  actor: Actor,
  id: string,
  action: 'decline' | 'withdrawOffer',
  reason: string,
) {
  return run(actor, async (tx, notes) => {
    const contract = await lockContract(tx, actor, id);
    const t = requireTransition(contract, action);
    const now = new Date();
    await tx.contract.update({
      where: { id },
      data: { status: t.to, cancelledAt: now, cancelledById: actor.userId, cancelReason: reason },
    });
    // The job reopens for other proposals.
    await tx.job.update({ where: { id: contract.job_id }, data: { status: 'PUBLISHED' } });
    if (action === 'decline') {
      await tx.proposal.update({
        where: { id: contract.proposal_id },
        data: { status: 'WITHDRAWN', statusChangedAt: now },
      });
    }
    await event(
      tx,
      id,
      actor.userId,
      action === 'decline' ? 'contract.declined' : 'contract.offer_withdrawn',
      { reason },
    );
    notes.push(
      await notifyOther(
        tx,
        contract,
        actor,
        'CONTRACT_STATUS_CHANGED',
        action === 'decline'
          ? `${actor.name} declined the contract offer`
          : 'A contract offer was withdrawn',
        `"${contract.title}"`,
        `contract-${action}:${id}`,
      ),
    );
    return { id, status: t.to };
  });
}

export function addMilestone(actor: Actor, id: string, input: z.infer<typeof milestoneSchema>) {
  return run(actor, async (tx, notes) => {
    const contract = await lockContract(tx, actor, id);
    if (contract.role !== 'client') throw errors.forbidden();
    if (contract.project_type !== 'FIXED')
      throw errors.invalidTransition('Milestones apply to fixed-price contracts only.');
    if (!['PENDING_ACCEPTANCE', ...CONTRACT_LIVE_STATES].includes(contract.status))
      throw errors.invalidTransition();
    const position = await tx.milestone.count({ where: { contractId: id } });
    const milestone = await tx.milestone.create({
      data: {
        contractId: id,
        title: input.title,
        description: input.description,
        amountMinor: BigInt(input.amountMinor),
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        position,
      },
      select: { id: true },
    });
    // Milestones added after the offer extend the agreed amount; the change is on the timeline.
    await tx.contract.update({
      where: { id },
      data: { amountMinor: { increment: BigInt(input.amountMinor) } },
    });
    await event(tx, id, actor.userId, 'milestone.added', {
      title: input.title,
      amountMinor: input.amountMinor,
    });
    notes.push(
      await notifyOther(
        tx,
        contract,
        actor,
        'MILESTONE_UPDATED',
        `New milestone on "${contract.title}"`,
        input.title,
        `milestone-added:${milestone.id}`,
      ),
    );
    return milestone;
  });
}

export function submitDeliverable(
  actor: Actor,
  id: string,
  input: z.infer<typeof deliverableSchema>,
) {
  return run(actor, async (tx, notes) => {
    const contract = await lockContract(tx, actor, id);
    const t = requireTransition(contract, 'submitWork');
    if (input.milestoneId) {
      const milestone = await tx.milestone.findFirst({
        where: { id: input.milestoneId, contractId: id },
      });
      if (!milestone)
        throw errors.validation([{ path: 'milestoneId', message: 'Unknown milestone' }]);
      if (!['PENDING', 'REVISION_REQUESTED'].includes(milestone.status))
        throw errors.invalidTransition('This milestone is not awaiting work.');
      await tx.milestone.update({ where: { id: milestone.id }, data: { status: 'SUBMITTED' } });
    }
    await assertAttachableFiles(tx, actor.userId, input.fileIds, 'DELIVERABLE');
    const deliverable = await tx.deliverable.create({
      data: {
        contractId: id,
        milestoneId: input.milestoneId,
        submittedById: actor.userId,
        note: input.note,
        files: { create: input.fileIds.map((fileId) => ({ fileId })) },
      },
      select: { id: true, status: true },
    });
    await tx.contract.update({ where: { id }, data: { status: t.to } });
    await event(tx, id, actor.userId, 'deliverable.submitted', { deliverableId: deliverable.id });
    notes.push(
      await notifyOther(
        tx,
        contract,
        actor,
        'DELIVERABLE_SUBMITTED',
        `Work submitted on "${contract.title}"`,
        'Review the deliverable and approve it or request changes.',
        `deliverable:${deliverable.id}`,
      ),
    );
    return deliverable;
  });
}

async function lockSubmittedDeliverable(tx: Tx, contractId: string, deliverableId: string) {
  const deliverable = await tx.deliverable.findFirst({
    where: { id: deliverableId, contractId, status: 'SUBMITTED' },
  });
  if (!deliverable) throw errors.notFound('deliverable');
  return deliverable;
}

export function reviewDeliverable(
  actor: Actor,
  contractId: string,
  deliverableId: string,
  decision: 'approve' | 'requestRevision',
  note: string,
) {
  return run(actor, async (tx, notes) => {
    const contract = await lockContract(tx, actor, contractId);
    const t = requireTransition(
      contract,
      decision === 'approve' ? 'approveWork' : 'requestRevision',
    );
    const deliverable = await lockSubmittedDeliverable(tx, contractId, deliverableId);
    const now = new Date();
    await tx.deliverable.update({
      where: { id: deliverable.id },
      data: {
        status: decision === 'approve' ? 'APPROVED' : 'REVISION_REQUESTED',
        reviewNote: note || null,
        reviewedAt: now,
      },
    });
    if (deliverable.milestoneId) {
      await tx.milestone.update({
        where: { id: deliverable.milestoneId },
        data:
          decision === 'approve'
            ? { status: 'APPROVED', approvedAt: now }
            : { status: 'REVISION_REQUESTED' },
      });
    }
    await tx.contract.update({ where: { id: contractId }, data: { status: t.to } });
    await event(
      tx,
      contractId,
      actor.userId,
      decision === 'approve' ? 'deliverable.approved' : 'deliverable.revision_requested',
      { deliverableId, note: note || null },
    );
    notes.push(
      await notifyOther(
        tx,
        contract,
        actor,
        decision === 'approve' ? 'MILESTONE_UPDATED' : 'REVISION_REQUESTED',
        decision === 'approve'
          ? `Work approved on "${contract.title}"`
          : `Changes requested on "${contract.title}"`,
        note.slice(0, 200),
        `deliverable-${decision}:${deliverableId}`,
      ),
    );
    return { id: contractId, status: t.to };
  });
}

export function completeContract(actor: Actor, id: string) {
  return run(actor, async (tx, notes) => {
    const contract = await lockContract(tx, actor, id);
    const t = requireTransition(contract, 'complete');
    const now = new Date();
    // Completing while work is under review approves the pending submission.
    const pending = await tx.deliverable.findMany({
      where: { contractId: id, status: 'SUBMITTED' },
      select: { id: true, milestoneId: true },
    });
    for (const d of pending) {
      await tx.deliverable.update({
        where: { id: d.id },
        data: { status: 'APPROVED', reviewedAt: now },
      });
      if (d.milestoneId)
        await tx.milestone.update({
          where: { id: d.milestoneId },
          data: { status: 'APPROVED', approvedAt: now },
        });
    }
    await tx.contract.update({ where: { id }, data: { status: t.to, completedAt: now } });
    await tx.job.update({
      where: { id: contract.job_id },
      data: { status: 'COMPLETED', closedAt: now },
    });
    await event(tx, id, actor.userId, 'contract.completed');
    notes.push(
      await notifyOther(
        tx,
        contract,
        actor,
        'CONTRACT_COMPLETED',
        `"${contract.title}" is complete`,
        `You have ${REVIEW_WINDOW_DAYS} days to leave a review.`,
        `contract-completed:${id}`,
      ),
    );
    return { id, status: t.to };
  });
}

export function cancelContract(actor: Actor, id: string, reason: string) {
  return run(actor, async (tx, notes) => {
    const contract = await lockContract(tx, actor, id);
    const t = requireTransition(contract, 'cancel');
    const now = new Date();
    await tx.contract.update({
      where: { id },
      data: { status: t.to, cancelledAt: now, cancelledById: actor.userId, cancelReason: reason },
    });
    await tx.job.update({
      where: { id: contract.job_id },
      data: { status: 'CANCELLED', closedAt: now },
    });
    await event(tx, id, actor.userId, 'contract.cancelled', { reason });
    notes.push(
      await notifyOther(
        tx,
        contract,
        actor,
        'CONTRACT_STATUS_CHANGED',
        `"${contract.title}" was cancelled`,
        reason.slice(0, 200),
        `contract-cancelled:${id}`,
      ),
    );
    return { id, status: t.to };
  });
}

// ----------------------------------------------------------------------------- reviews

/**
 * Two-way, double-blind reviews: each party may review once, only after completion and within
 * the review window. Both reviews are revealed when the second arrives (or by the worker when the
 * window closes). Reviews are immutable once submitted; moderators can hide them.
 */
export function submitReview(
  actor: Actor,
  contractId: string,
  input: { rating: number; body: string },
) {
  return run(actor, async (tx, notes) => {
    const contract = await lockContract(tx, actor, contractId);
    if (contract.status !== 'COMPLETED')
      throw errors.invalidTransition('Reviews open when the contract is completed.');
    const full = await tx.contract.findUniqueOrThrow({
      where: { id: contractId },
      select: { completedAt: true },
    });
    if (
      !full.completedAt ||
      Date.now() - full.completedAt.getTime() > REVIEW_WINDOW_DAYS * DAY_MS
    ) {
      throw errors.invalidTransition('The review period for this contract has ended.');
    }
    const revieweeId = contract.role === 'client' ? contract.freelancer_id : contract.client_id;
    const review = await tx.review.create({
      data: {
        contractId,
        reviewerId: actor.userId,
        revieweeId,
        projectTitle: contract.title,
        rating: input.rating,
        body: input.body,
      },
      select: { id: true },
    });
    // The counterparty's unpublished review is invisible here (RLS), so a participant-checked
    // SECURITY DEFINER function decides whether both reviews now exist and reveals them.
    const [reveal] = await tx.$queryRaw<{ published: boolean }[]>`
      SELECT publish_contract_reviews_if_complete(${contractId}::uuid) AS published`;
    const published = reveal?.published === true;
    if (published) {
      for (const userId of [revieweeId, actor.userId]) {
        notes.push(
          await createNotification(tx, {
            userId,
            type: 'REVIEW_RECEIVED',
            title: `Reviews for "${contract.title}" are now visible`,
            link: `/app/contracts/${contractId}`,
            dedupeKey: `reviews-published:${contractId}`,
          }),
        );
      }
    }
    await event(tx, contractId, actor.userId, 'review.submitted');
    return { id: review.id, published };
  });
}
