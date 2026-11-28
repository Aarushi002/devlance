import { z } from 'zod';
import { availabilityValues, profileVisibilityValues, workspaceValues } from '../enums.js';
import { FREELANCER_PROFILE_RULES as R } from '../eligibility.js';
import {
  countryCode,
  currencySchema,
  idSchema,
  longText,
  minorAmount,
  optionalExternalUrl,
  text,
} from './common.js';

export const updateAccountSchema = z.strictObject({
  name: text(2, 80),
});

export const setWorkspaceSchema = z.strictObject({
  workspace: z.enum(workspaceValues),
});

export const capabilityParams = z.strictObject({
  capability: z.enum(['client', 'freelancer']),
});

const languageSchema = z.strictObject({
  name: text(2, 40),
  level: z.enum(['BASIC', 'CONVERSATIONAL', 'FLUENT', 'NATIVE']),
});

export const freelancerProfileSchema = z.strictObject({
  headline: text(R.headlineMin, R.headlineMax),
  bio: longText(0, R.bioMax),
  primaryCategoryId: idSchema.nullable(),
  hourlyRateMinor: minorAmount.nullable(),
  currency: currencySchema,
  country: countryCode.nullable(),
  city: text(0, 80).nullable(),
  availability: z.enum(availabilityValues).nullable(),
  languages: z.array(languageSchema).max(10),
  githubUrl: optionalExternalUrl,
  linkedinUrl: optionalExternalUrl,
  websiteUrl: optionalExternalUrl,
  visibility: z.enum(profileVisibilityValues),
});
export type FreelancerProfileInput = z.infer<typeof freelancerProfileSchema>;

export const freelancerSkillsSchema = z.strictObject({
  skills: z
    .array(
      z.strictObject({
        skillId: idSchema,
        yearsExperience: z.number().int().min(0).max(50),
      }),
    )
    .max(R.maxSkills)
    .refine((list) => new Set(list.map((s) => s.skillId)).size === list.length, 'Duplicate skill'),
});

const monthYear = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM');

export const experienceSchema = z.strictObject({
  title: text(2, 100),
  company: text(1, 100),
  location: text(0, 100).nullable(),
  startMonth: monthYear,
  endMonth: monthYear.nullable(),
  description: longText(0, 2000).nullable(),
});

export const educationSchema = z.strictObject({
  institution: text(2, 120),
  degree: text(0, 120).nullable(),
  fieldOfStudy: text(0, 120).nullable(),
  startYear: z.number().int().min(1950).max(2100).nullable(),
  endYear: z.number().int().min(1950).max(2100).nullable(),
});

export const certificationSchema = z.strictObject({
  name: text(2, 150),
  issuer: text(2, 120),
  issuedMonth: monthYear.nullable(),
  credentialUrl: optionalExternalUrl,
});

export const clientProfileSchema = z.strictObject({
  displayName: text(2, 80),
  companyName: text(0, 120).nullable(),
  companySize: z.enum(['SOLO', 'SMALL', 'MEDIUM', 'LARGE']).nullable(),
  websiteUrl: optionalExternalUrl,
  country: countryCode.nullable(),
  about: longText(0, 2000).nullable(),
});
export type ClientProfileInput = z.infer<typeof clientProfileSchema>;

export const portfolioProjectSchema = z.strictObject({
  title: text(3, 120),
  description: longText(20, 3000),
  techStack: z.array(text(1, 40)).max(20),
  liveUrl: optionalExternalUrl,
  repoUrl: optionalExternalUrl,
  fileIds: z.array(idSchema).max(8),
});
export type PortfolioProjectInput = z.infer<typeof portfolioProjectSchema>;

export const portfolioOrderSchema = z.strictObject({
  projectIds: z.array(idSchema).min(1).max(100),
});

export const freelancerSearchQuery = z.strictObject({
  q: z.string().trim().max(200).optional(),
  category: z.string().max(80).optional(),
  skills: z
    .string()
    .max(500)
    .optional()
    .transform((s) => (s ? s.split(',').filter(Boolean).slice(0, 10) : [])),
  country: countryCode.optional(),
  availability: z.enum(availabilityValues).optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
