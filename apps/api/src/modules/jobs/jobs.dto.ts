import { JOB_PUBLIC_STATES, type JobStatus } from '@devlance/shared';
import type { Prisma } from '../../db/client.js';

/** Fields selected for list views. Client email and moderation notes are never selected. */
export const jobSummarySelect = {
  id: true,
  title: true,
  description: true,
  experienceLevel: true,
  projectType: true,
  currency: true,
  budgetMinMinor: true,
  budgetMaxMinor: true,
  hourlyRateMinMinor: true,
  hourlyRateMaxMinor: true,
  estimatedHours: true,
  estimatedDuration: true,
  deadline: true,
  proposalDeadline: true,
  visibility: true,
  status: true,
  publishedAt: true,
  proposalCount: true,
  createdAt: true,
  category: { select: { id: true, name: true, slug: true } },
  skills: { select: { skill: { select: { id: true, name: true, slug: true } } } },
  client: {
    select: {
      id: true,
      clientProfile: { select: { displayName: true, companyName: true, country: true } },
    },
  },
} satisfies Prisma.JobSelect;

export type JobSummaryRow = Prisma.JobGetPayload<{ select: typeof jobSummarySelect }>;

const str = (v: bigint | null) => (v === null ? null : v.toString());
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export const EXCERPT_LENGTH = 280;

export function toJobSummary(job: JobSummaryRow) {
  return {
    id: job.id,
    title: job.title,
    excerpt:
      job.description.length > EXCERPT_LENGTH
        ? `${job.description.slice(0, EXCERPT_LENGTH).trimEnd()}…`
        : job.description,
    experienceLevel: job.experienceLevel,
    projectType: job.projectType,
    currency: job.currency,
    budgetMinMinor: str(job.budgetMinMinor),
    budgetMaxMinor: str(job.budgetMaxMinor),
    hourlyRateMinMinor: str(job.hourlyRateMinMinor),
    hourlyRateMaxMinor: str(job.hourlyRateMaxMinor),
    estimatedHours: job.estimatedHours,
    estimatedDuration: job.estimatedDuration,
    deadline: day(job.deadline),
    proposalDeadline: day(job.proposalDeadline),
    visibility: job.visibility,
    status: job.status,
    publishedAt: job.publishedAt,
    proposalCount: job.proposalCount,
    category: job.category,
    skills: job.skills.map((s) => s.skill),
    client: {
      id: job.client.id,
      displayName: job.client.clientProfile?.displayName ?? 'Client',
      companyName: job.client.clientProfile?.companyName ?? null,
      country: job.client.clientProfile?.country ?? null,
    },
  };
}

/** A job is visible to the public when published (or later), public and not removed. */
export function publicJobWhere(): Prisma.JobWhereInput {
  return {
    status: { in: [...JOB_PUBLIC_STATES] as JobStatus[] },
    visibility: 'PUBLIC',
    moderationState: 'ACTIVE',
    client: { status: 'ACTIVE' },
  };
}
