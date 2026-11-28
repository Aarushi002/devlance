/**
 * Domain enumerations. These mirror the Prisma enums in apps/api/prisma/schema.prisma and are
 * defined as `as const` objects (not TS `enum`) so they are plain JavaScript values usable in
 * Zod schemas on both client and server.
 */
function values<T extends Record<string, string>>(obj: T): [T[keyof T], ...T[keyof T][]] {
  return Object.values(obj) as [T[keyof T], ...T[keyof T][]];
}

export const UserStatus = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  PENDING_DELETION: 'PENDING_DELETION',
  DELETED: 'DELETED',
} as const;
export type UserStatus = (typeof UserStatus)[keyof typeof UserStatus];

export const Workspace = { CLIENT: 'CLIENT', FREELANCER: 'FREELANCER' } as const;
export type Workspace = (typeof Workspace)[keyof typeof Workspace];
export const workspaceValues = values(Workspace);

export const ProfileVisibility = {
  PUBLIC: 'PUBLIC',
  LOGGED_IN: 'LOGGED_IN',
  HIDDEN: 'HIDDEN',
} as const;
export type ProfileVisibility = (typeof ProfileVisibility)[keyof typeof ProfileVisibility];
export const profileVisibilityValues = values(ProfileVisibility);

export const Availability = {
  FULL_TIME: 'FULL_TIME',
  PART_TIME: 'PART_TIME',
  LIMITED: 'LIMITED',
  UNAVAILABLE: 'UNAVAILABLE',
} as const;
export type Availability = (typeof Availability)[keyof typeof Availability];
export const availabilityValues = values(Availability);

export const ExperienceLevel = {
  ENTRY: 'ENTRY',
  INTERMEDIATE: 'INTERMEDIATE',
  EXPERT: 'EXPERT',
} as const;
export type ExperienceLevel = (typeof ExperienceLevel)[keyof typeof ExperienceLevel];
export const experienceLevelValues = values(ExperienceLevel);

export const ProjectType = { FIXED: 'FIXED', HOURLY: 'HOURLY' } as const;
export type ProjectType = (typeof ProjectType)[keyof typeof ProjectType];
export const projectTypeValues = values(ProjectType);

export const JobVisibility = { PUBLIC: 'PUBLIC', INVITE_ONLY: 'INVITE_ONLY' } as const;
export type JobVisibility = (typeof JobVisibility)[keyof typeof JobVisibility];
export const jobVisibilityValues = values(JobVisibility);

export const JobStatus = {
  DRAFT: 'DRAFT',
  PUBLISHED: 'PUBLISHED',
  PAUSED: 'PAUSED',
  AWARDED: 'AWARDED',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  CLOSED: 'CLOSED',
} as const;
export type JobStatus = (typeof JobStatus)[keyof typeof JobStatus];
export const jobStatusValues = values(JobStatus);

export const ModerationState = { ACTIVE: 'ACTIVE', REMOVED: 'REMOVED' } as const;
export type ModerationState = (typeof ModerationState)[keyof typeof ModerationState];

export const EstimatedDuration = {
  LESS_THAN_WEEK: 'LESS_THAN_WEEK',
  ONE_TO_FOUR_WEEKS: 'ONE_TO_FOUR_WEEKS',
  ONE_TO_THREE_MONTHS: 'ONE_TO_THREE_MONTHS',
  THREE_TO_SIX_MONTHS: 'THREE_TO_SIX_MONTHS',
  MORE_THAN_SIX_MONTHS: 'MORE_THAN_SIX_MONTHS',
} as const;
export type EstimatedDuration = (typeof EstimatedDuration)[keyof typeof EstimatedDuration];
export const estimatedDurationValues = values(EstimatedDuration);

export const InvitationStatus = {
  PENDING: 'PENDING',
  ACCEPTED: 'ACCEPTED',
  DECLINED: 'DECLINED',
  CANCELLED: 'CANCELLED',
} as const;
export type InvitationStatus = (typeof InvitationStatus)[keyof typeof InvitationStatus];

export const ProposalStatus = {
  SUBMITTED: 'SUBMITTED',
  UNDER_REVIEW: 'UNDER_REVIEW',
  SHORTLISTED: 'SHORTLISTED',
  ACCEPTED: 'ACCEPTED',
  REJECTED: 'REJECTED',
  WITHDRAWN: 'WITHDRAWN',
} as const;
export type ProposalStatus = (typeof ProposalStatus)[keyof typeof ProposalStatus];
export const proposalStatusValues = values(ProposalStatus);

export const ContractStatus = {
  PENDING_ACCEPTANCE: 'PENDING_ACCEPTANCE',
  ACTIVE: 'ACTIVE',
  SUBMITTED_FOR_REVIEW: 'SUBMITTED_FOR_REVIEW',
  REVISION_REQUESTED: 'REVISION_REQUESTED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
} as const;
export type ContractStatus = (typeof ContractStatus)[keyof typeof ContractStatus];
export const contractStatusValues = values(ContractStatus);

export const MilestoneStatus = {
  PENDING: 'PENDING',
  SUBMITTED: 'SUBMITTED',
  REVISION_REQUESTED: 'REVISION_REQUESTED',
  APPROVED: 'APPROVED',
} as const;
export type MilestoneStatus = (typeof MilestoneStatus)[keyof typeof MilestoneStatus];

export const DeliverableStatus = {
  SUBMITTED: 'SUBMITTED',
  REVISION_REQUESTED: 'REVISION_REQUESTED',
  APPROVED: 'APPROVED',
} as const;
export type DeliverableStatus = (typeof DeliverableStatus)[keyof typeof DeliverableStatus];

export const FilePurpose = {
  AVATAR: 'AVATAR',
  PORTFOLIO: 'PORTFOLIO',
  JOB_ATTACHMENT: 'JOB_ATTACHMENT',
  PROPOSAL_ATTACHMENT: 'PROPOSAL_ATTACHMENT',
  DELIVERABLE: 'DELIVERABLE',
  MESSAGE_ATTACHMENT: 'MESSAGE_ATTACHMENT',
} as const;
export type FilePurpose = (typeof FilePurpose)[keyof typeof FilePurpose];
export const filePurposeValues = values(FilePurpose);

export const FileStatus = {
  PENDING_UPLOAD: 'PENDING_UPLOAD',
  SCANNING: 'SCANNING',
  CLEAN: 'CLEAN',
  REJECTED: 'REJECTED',
  DELETED: 'DELETED',
} as const;
export type FileStatus = (typeof FileStatus)[keyof typeof FileStatus];

export const ReportTargetType = {
  USER: 'USER',
  JOB: 'JOB',
  PROPOSAL: 'PROPOSAL',
  MESSAGE: 'MESSAGE',
  REVIEW: 'REVIEW',
  FILE: 'FILE',
} as const;
export type ReportTargetType = (typeof ReportTargetType)[keyof typeof ReportTargetType];
export const reportTargetTypeValues = values(ReportTargetType);

/** The nine report categories requested by the platform owner (decision C4). */
export const ReportCategory = {
  FRAUDULENT_JOB: 'FRAUDULENT_JOB',
  SPAM: 'SPAM',
  FAKE_PROFILE: 'FAKE_PROFILE',
  HARASSMENT: 'HARASSMENT',
  INAPPROPRIATE_CONTENT: 'INAPPROPRIATE_CONTENT',
  MALICIOUS_FILE: 'MALICIOUS_FILE',
  IMPERSONATION: 'IMPERSONATION',
  SUSPICIOUS_ACTIVITY: 'SUSPICIOUS_ACTIVITY',
  PROHIBITED_SERVICE: 'PROHIBITED_SERVICE',
} as const;
export type ReportCategory = (typeof ReportCategory)[keyof typeof ReportCategory];
export const reportCategoryValues = values(ReportCategory);

export const ReportStatus = {
  OPEN: 'OPEN',
  IN_REVIEW: 'IN_REVIEW',
  ACTIONED: 'ACTIONED',
  DISMISSED: 'DISMISSED',
} as const;
export type ReportStatus = (typeof ReportStatus)[keyof typeof ReportStatus];
export const reportStatusValues = values(ReportStatus);

export const NotificationType = {
  PROPOSAL_RECEIVED: 'PROPOSAL_RECEIVED',
  PROPOSAL_SHORTLISTED: 'PROPOSAL_SHORTLISTED',
  PROPOSAL_ACCEPTED: 'PROPOSAL_ACCEPTED',
  PROPOSAL_REJECTED: 'PROPOSAL_REJECTED',
  MESSAGE_RECEIVED: 'MESSAGE_RECEIVED',
  JOB_INVITATION: 'JOB_INVITATION',
  CONTRACT_OFFERED: 'CONTRACT_OFFERED',
  CONTRACT_STATUS_CHANGED: 'CONTRACT_STATUS_CHANGED',
  MILESTONE_UPDATED: 'MILESTONE_UPDATED',
  DELIVERABLE_SUBMITTED: 'DELIVERABLE_SUBMITTED',
  REVISION_REQUESTED: 'REVISION_REQUESTED',
  CONTRACT_COMPLETED: 'CONTRACT_COMPLETED',
  REVIEW_RECEIVED: 'REVIEW_RECEIVED',
  SECURITY_ALERT: 'SECURITY_ALERT',
} as const;
export type NotificationType = (typeof NotificationType)[keyof typeof NotificationType];
export const notificationTypeValues = values(NotificationType);
