import type { LABELS } from '../lib/format';
import type { JobSummary } from './marketplace';

export type ProposalStatus = keyof typeof LABELS.proposalStatus;
export type ContractStatus = keyof typeof LABELS.contractStatus;

export interface Proposal {
  id: string;
  status: ProposalStatus;
  statusChangedAt: string;
  createdAt: string;
  coverLetter: string;
  approach: string;
  currency: string;
  amountMinor: string | null;
  hourlyRateMinor: string | null;
  estimatedHours: number | null;
  deliveryDays: number;
  milestones: { title: string; amountMinor: string; dueInDays: number }[];
  attachments: { id: string; name: string; type: string | null; url: string }[];
  contract: { id: string; status: ContractStatus } | null;
  job: {
    id: string;
    title: string;
    status: JobSummary['status'];
    projectType: 'FIXED' | 'HOURLY';
    currency: string;
    budgetMinMinor: string | null;
    budgetMaxMinor: string | null;
    hourlyRateMinMinor: string | null;
    hourlyRateMaxMinor: string | null;
  };
  freelancer: {
    id: string;
    name: string;
    headline: string;
    country: string | null;
    availability: string | null;
    avatarUrl: string | null;
    skills: string[];
  };
  portfolioProjectIds: string[];
  portfolio?: {
    id: string;
    title: string;
    techStack: string[];
    liveUrl: string | null;
    repoUrl: string | null;
  }[];
  viewerRole: 'client' | 'freelancer';
}

export interface ContractSummary {
  id: string;
  jobId: string;
  proposalId: string;
  title: string;
  projectType: 'FIXED' | 'HOURLY';
  currency: string;
  amountMinor: string | null;
  hourlyRateMinor: string | null;
  estimatedHours: number | null;
  startDate: string | null;
  expectedEndDate: string | null;
  status: ContractStatus;
  createdAt: string;
  completedAt: string | null;
  viewerRole: 'client' | 'freelancer';
  client: { id: string; name: string; companyName: string | null };
  freelancer: { id: string; name: string; headline: string };
}

export function proposalTone(status: ProposalStatus) {
  return status === 'SHORTLISTED'
    ? 'ochre'
    : status === 'ACCEPTED'
      ? 'success'
      : status === 'REJECTED' || status === 'WITHDRAWN'
        ? 'neutral'
        : status === 'UNDER_REVIEW'
          ? 'info'
          : 'pine';
}

export function contractTone(status: ContractStatus) {
  return status === 'ACTIVE'
    ? 'pine'
    : status === 'SUBMITTED_FOR_REVIEW'
      ? 'info'
      : status === 'REVISION_REQUESTED' || status === 'PENDING_ACCEPTANCE'
        ? 'warning'
        : status === 'COMPLETED'
          ? 'success'
          : 'neutral';
}
