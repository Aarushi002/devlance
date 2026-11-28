import { ContractStatus, JobStatus, MilestoneStatus, ProposalStatus } from '../enums.js';

/**
 * Explicit state machines. The API enforces them inside transactions (with the row locked);
 * the web app uses them only to decide which actions to offer. Each transition names the actor
 * allowed to perform it — "system" transitions are never reachable from a user-facing endpoint.
 */
export type Actor = 'owner' | 'client' | 'freelancer' | 'participant' | 'system';

export interface Transition<S extends string, A extends string> {
  action: A;
  from: readonly S[];
  to: S;
  actor: Actor;
}

export function findTransition<S extends string, A extends string>(
  machine: readonly Transition<S, A>[],
  action: A,
  from: S,
): Transition<S, A> | undefined {
  return machine.find((t) => t.action === action && t.from.includes(from));
}

export function availableActions<S extends string, A extends string>(
  machine: readonly Transition<S, A>[],
  from: S,
  actor: Actor,
): A[] {
  return machine.filter((t) => t.actor === actor && t.from.includes(from)).map((t) => t.action);
}

const J = JobStatus;
export type JobAction =
  | 'publish'
  | 'pause'
  | 'resume'
  | 'close'
  | 'cancel'
  | 'award'
  | 'reopen'
  | 'start'
  | 'complete'
  | 'abort'
  | 'expire';

export const jobMachine: readonly Transition<JobStatus, JobAction>[] = [
  { action: 'publish', from: [J.DRAFT], to: J.PUBLISHED, actor: 'owner' },
  { action: 'pause', from: [J.PUBLISHED], to: J.PAUSED, actor: 'owner' },
  { action: 'resume', from: [J.PAUSED], to: J.PUBLISHED, actor: 'owner' },
  { action: 'close', from: [J.PUBLISHED, J.PAUSED], to: J.CLOSED, actor: 'owner' },
  { action: 'cancel', from: [J.DRAFT, J.PUBLISHED, J.PAUSED], to: J.CANCELLED, actor: 'owner' },
  // System transitions driven by the proposal/contract workflow.
  { action: 'award', from: [J.PUBLISHED, J.PAUSED], to: J.AWARDED, actor: 'system' },
  { action: 'reopen', from: [J.AWARDED], to: J.PUBLISHED, actor: 'system' },
  { action: 'start', from: [J.AWARDED], to: J.IN_PROGRESS, actor: 'system' },
  { action: 'complete', from: [J.IN_PROGRESS], to: J.COMPLETED, actor: 'system' },
  { action: 'abort', from: [J.IN_PROGRESS], to: J.CANCELLED, actor: 'system' },
  { action: 'expire', from: [J.PUBLISHED], to: J.CLOSED, actor: 'system' },
];

/** Jobs in these states accept edits to their descriptive fields by the owner. */
export const JOB_EDITABLE_STATES: readonly JobStatus[] = [J.DRAFT, J.PUBLISHED, J.PAUSED];

/** States in which a job is publicly listed (subject to visibility and moderation). */
export const JOB_PUBLIC_STATES: readonly JobStatus[] = [
  J.PUBLISHED,
  J.AWARDED,
  J.IN_PROGRESS,
  J.COMPLETED,
  J.CLOSED,
];

const P = ProposalStatus;
export type ProposalAction = 'review' | 'shortlist' | 'reject' | 'withdraw' | 'accept';
const OPEN_PROPOSAL: readonly ProposalStatus[] = [P.SUBMITTED, P.UNDER_REVIEW, P.SHORTLISTED];

export const proposalMachine: readonly Transition<ProposalStatus, ProposalAction>[] = [
  { action: 'review', from: [P.SUBMITTED], to: P.UNDER_REVIEW, actor: 'system' },
  { action: 'shortlist', from: [P.SUBMITTED, P.UNDER_REVIEW], to: P.SHORTLISTED, actor: 'client' },
  { action: 'reject', from: OPEN_PROPOSAL, to: P.REJECTED, actor: 'client' },
  { action: 'withdraw', from: OPEN_PROPOSAL, to: P.WITHDRAWN, actor: 'freelancer' },
  { action: 'accept', from: OPEN_PROPOSAL, to: P.ACCEPTED, actor: 'system' },
];

export const PROPOSAL_OPEN_STATES = OPEN_PROPOSAL;
/** Freelancers may edit the substance of a proposal only before the client has looked at it. */
export const PROPOSAL_EDITABLE_STATES: readonly ProposalStatus[] = [P.SUBMITTED];

const C = ContractStatus;
export type ContractAction =
  | 'accept'
  | 'decline'
  | 'withdrawOffer'
  | 'submitWork'
  | 'requestRevision'
  | 'approveWork'
  | 'complete'
  | 'cancel';

export const contractMachine: readonly Transition<ContractStatus, ContractAction>[] = [
  { action: 'accept', from: [C.PENDING_ACCEPTANCE], to: C.ACTIVE, actor: 'freelancer' },
  { action: 'decline', from: [C.PENDING_ACCEPTANCE], to: C.CANCELLED, actor: 'freelancer' },
  { action: 'withdrawOffer', from: [C.PENDING_ACCEPTANCE], to: C.CANCELLED, actor: 'client' },
  {
    action: 'submitWork',
    from: [C.ACTIVE, C.REVISION_REQUESTED],
    to: C.SUBMITTED_FOR_REVIEW,
    actor: 'freelancer',
  },
  {
    action: 'requestRevision',
    from: [C.SUBMITTED_FOR_REVIEW],
    to: C.REVISION_REQUESTED,
    actor: 'client',
  },
  { action: 'approveWork', from: [C.SUBMITTED_FOR_REVIEW], to: C.ACTIVE, actor: 'client' },
  {
    action: 'complete',
    from: [C.ACTIVE, C.SUBMITTED_FOR_REVIEW],
    to: C.COMPLETED,
    actor: 'client',
  },
  {
    action: 'cancel',
    from: [C.ACTIVE, C.REVISION_REQUESTED, C.SUBMITTED_FOR_REVIEW],
    to: C.CANCELLED,
    actor: 'participant',
  },
];

export const CONTRACT_TERMINAL_STATES: readonly ContractStatus[] = [C.COMPLETED, C.CANCELLED];
export const CONTRACT_LIVE_STATES: readonly ContractStatus[] = [
  C.ACTIVE,
  C.SUBMITTED_FOR_REVIEW,
  C.REVISION_REQUESTED,
];

const M = MilestoneStatus;
export type MilestoneAction = 'submit' | 'requestRevision' | 'approve';
export const milestoneMachine: readonly Transition<MilestoneStatus, MilestoneAction>[] = [
  {
    action: 'submit',
    from: [M.PENDING, M.REVISION_REQUESTED],
    to: M.SUBMITTED,
    actor: 'freelancer',
  },
  { action: 'requestRevision', from: [M.SUBMITTED], to: M.REVISION_REQUESTED, actor: 'client' },
  { action: 'approve', from: [M.SUBMITTED], to: M.APPROVED, actor: 'client' },
];
