import { z } from 'zod';
import {
  estimatedDurationValues,
  experienceLevelValues,
  jobVisibilityValues,
  projectTypeValues,
} from '../enums.js';
import { currencySchema, idSchema, longText, minorAmount, text } from './common.js';

const isoDate = z.iso.date();

/**
 * Job create/update payload. Status, clientId, publishedAt, proposalCount and moderation fields
 * are deliberately absent: they are only ever set by the server.
 */
const jobFields = {
  title: text(10, 120),
  description: longText(50, 10000),
  categoryId: idSchema,
  skillIds: z
    .array(idSchema)
    .min(1, 'Add at least one skill')
    .max(15)
    .refine((ids) => new Set(ids).size === ids.length, 'Duplicate skill'),
  experienceLevel: z.enum(experienceLevelValues),
  projectType: z.enum(projectTypeValues),
  currency: currencySchema,
  budgetMinMinor: minorAmount.nullable(),
  budgetMaxMinor: minorAmount.nullable(),
  hourlyRateMinMinor: minorAmount.nullable(),
  hourlyRateMaxMinor: minorAmount.nullable(),
  estimatedHours: z.number().int().min(1).max(5000).nullable(),
  estimatedDuration: z.enum(estimatedDurationValues),
  deadline: isoDate.nullable(),
  proposalDeadline: isoDate.nullable(),
  visibility: z.enum(jobVisibilityValues),
  attachmentFileIds: z.array(idSchema).max(5),
};

function checkBudget(
  job: {
    projectType: string;
    budgetMinMinor: string | null;
    budgetMaxMinor: string | null;
    hourlyRateMinMinor: string | null;
    hourlyRateMaxMinor: string | null;
  },
  ctx: z.RefinementCtx,
) {
  const pairs: [string | null, string | null, string][] =
    job.projectType === 'FIXED'
      ? [[job.budgetMinMinor, job.budgetMaxMinor, 'budgetMaxMinor']]
      : [[job.hourlyRateMinMinor, job.hourlyRateMaxMinor, 'hourlyRateMaxMinor']];
  for (const [min, max, path] of pairs) {
    if (!max) {
      ctx.addIssue({ code: 'custom', path: [path], message: 'Enter a budget' });
    } else if (min && BigInt(min) > BigInt(max)) {
      ctx.addIssue({
        code: 'custom',
        path: [path],
        message: 'Maximum must be at least the minimum',
      });
    }
  }
}

export const jobDraftSchema = z.strictObject(jobFields).superRefine(checkBudget);
export type JobInput = z.infer<typeof jobDraftSchema>;

export const jobSearchQuery = z.strictObject({
  q: z.string().trim().max(200).optional(),
  category: z.string().max(80).optional(),
  skills: z
    .string()
    .max(500)
    .optional()
    .transform((s) => (s ? s.split(',').filter(Boolean).slice(0, 10) : [])),
  type: z.enum(projectTypeValues).optional(),
  experience: z.enum(experienceLevelValues).optional(),
  /** Budget filter in major units of the default currency, for readable URLs. */
  budgetMin: z.coerce.number().int().min(0).max(100_000_000).optional(),
  budgetMax: z.coerce.number().int().min(0).max(100_000_000).optional(),
  posted: z.enum(['24h', '3d', '7d', '30d']).optional(),
  sort: z.enum(['relevance', 'newest', 'budget_high', 'budget_low']).default('newest'),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
export type JobSearchQuery = z.infer<typeof jobSearchQuery>;

export const myJobsQuery = z.strictObject({
  status: z.enum(['draft', 'open', 'active', 'closed', 'all']).default('all'),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export const jobTransitionParams = z.strictObject({
  id: idSchema,
  action: z.enum(['publish', 'pause', 'resume', 'close', 'cancel']),
});

export const invitationSchema = z.strictObject({
  freelancerId: idSchema,
  message: longText(0, 1000),
});
