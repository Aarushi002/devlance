import { z } from 'zod';
import { idSchema, longText, minorAmount, text } from './common.js';

/** Proposal payload. Status, freelancerId and jobId come from the session and URL, never the body. */
export const proposalSchema = z.strictObject({
  coverLetter: longText(100, 5000),
  approach: longText(0, 5000),
  amountMinor: minorAmount.nullable(),
  hourlyRateMinor: minorAmount.nullable(),
  estimatedHours: z.number().int().min(1).max(5000).nullable(),
  deliveryDays: z.number().int().min(1).max(365),
  portfolioProjectIds: z.array(idSchema).max(5),
  attachmentFileIds: z.array(idSchema).max(5),
  milestones: z
    .array(
      z.strictObject({
        title: text(3, 120),
        amountMinor: minorAmount,
        dueInDays: z.number().int().min(1).max(365),
      }),
    )
    .max(10),
});
export type ProposalInput = z.infer<typeof proposalSchema>;

export const proposalListQuery = z.strictObject({
  status: z.enum(['all', 'active', 'shortlisted', 'rejected']).default('all'),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const awardSchema = z.strictObject({
  startDate: z.iso.date(),
  expectedEndDate: z.iso.date().nullable(),
  scope: longText(20, 10000),
  milestones: z
    .array(
      z.strictObject({
        title: text(3, 120),
        description: longText(0, 2000),
        amountMinor: minorAmount,
        dueDate: z.iso.date().nullable(),
      }),
    )
    .max(20),
});
export type AwardInput = z.infer<typeof awardSchema>;

export const reasonSchema = z.strictObject({
  reason: longText(10, 1000),
});

export const milestoneSchema = z.strictObject({
  title: text(3, 120),
  description: longText(0, 2000),
  amountMinor: minorAmount,
  dueDate: z.iso.date().nullable(),
});

export const deliverableSchema = z.strictObject({
  milestoneId: idSchema.nullable(),
  note: longText(10, 5000),
  fileIds: z.array(idSchema).max(10),
});

export const reviewDecisionSchema = z.strictObject({
  note: longText(0, 2000),
});

export const reviewSchema = z.strictObject({
  rating: z.number().int().min(1).max(5),
  body: longText(20, 2000),
});

export const contractListQuery = z.strictObject({
  status: z.enum(['all', 'pending', 'active', 'completed', 'cancelled']).default('all'),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
