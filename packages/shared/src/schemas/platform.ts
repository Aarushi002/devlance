import { z } from 'zod';
import {
  filePurposeValues,
  notificationTypeValues,
  reportCategoryValues,
  reportStatusValues,
  reportTargetTypeValues,
} from '../enums.js';
import { staffPermissionValues } from '../permissions.js';
import { idSchema, longText, text } from './common.js';

// ---------- Messaging ----------
export const MESSAGE_MAX_LENGTH = 5000;

export const startConversationSchema = z.strictObject({
  userId: idSchema,
  jobId: idSchema.nullable(),
});

export const sendMessageSchema = z.strictObject({
  body: longText(1, MESSAGE_MAX_LENGTH),
  /** Client-generated idempotency key so retries never create duplicate messages. */
  clientMessageId: z.uuid(),
  attachmentFileIds: z.array(idSchema).max(5),
});

export const editMessageSchema = z.strictObject({
  body: longText(1, MESSAGE_MAX_LENGTH),
});

export const conversationListQuery = z.strictObject({
  q: z.string().trim().max(100).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});

export const socketTypingSchema = z.strictObject({ conversationId: idSchema });
export const socketReadSchema = z.strictObject({
  conversationId: idSchema,
  messageId: idSchema,
});

// ---------- Uploads ----------
export const UPLOAD_LIMITS = {
  /** Per-file size limits in bytes, by purpose. */
  maxBytes: {
    AVATAR: 2 * 1024 * 1024,
    PORTFOLIO: 8 * 1024 * 1024,
    JOB_ATTACHMENT: 15 * 1024 * 1024,
    PROPOSAL_ATTACHMENT: 10 * 1024 * 1024,
    DELIVERABLE: 50 * 1024 * 1024,
    MESSAGE_ATTACHMENT: 15 * 1024 * 1024,
  },
} as const;

export const createUploadSchema = z.strictObject({
  purpose: z.enum(filePurposeValues),
  fileName: z.string().trim().min(1).max(200),
  sizeBytes: z.number().int().min(1).max(UPLOAD_LIMITS.maxBytes.DELIVERABLE),
  contentType: z.string().trim().min(3).max(100),
});

// ---------- Notifications ----------
export const notificationPreferencesSchema = z.strictObject({
  preferences: z
    .array(z.strictObject({ type: z.enum(notificationTypeValues), emailEnabled: z.boolean() }))
    .max(notificationTypeValues.length),
});

// ---------- Reports ----------
export const createReportSchema = z.strictObject({
  targetType: z.enum(reportTargetTypeValues),
  targetId: idSchema,
  category: z.enum(reportCategoryValues),
  details: longText(10, 2000),
});

export const contactSchema = z.strictObject({
  name: text(2, 80),
  email: z.email().max(200),
  topic: z.enum(['GENERAL', 'SUPPORT', 'SAFETY', 'PRIVACY', 'PARTNERSHIP']),
  message: longText(20, 3000),
});

// ---------- Administration ----------
export const adminUserQuery = z.strictObject({
  q: z.string().trim().max(200).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'PENDING_DELETION', 'DELETED']).optional(),
  capability: z.enum(['client', 'freelancer', 'staff']).optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(25),
});

export const adminReasonSchema = z.strictObject({
  reason: longText(10, 1000),
});

export const adminReportQuery = z.strictObject({
  status: z.enum(reportStatusValues).optional(),
  category: z.enum(reportCategoryValues).optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(25),
});

export const adminResolveReportSchema = z.strictObject({
  status: z.enum(['IN_REVIEW', 'ACTIONED', 'DISMISSED']),
  resolutionNote: longText(0, 2000),
});

export const staffRoleSchema = z.strictObject({
  name: text(3, 60),
  description: longText(0, 300),
  permissions: z.array(z.enum(staffPermissionValues)).min(1).max(staffPermissionValues.length),
});

export const assignStaffRoleSchema = z.strictObject({
  userId: idSchema,
  roleId: idSchema,
  reason: longText(10, 1000),
});

export const taxonomyItemSchema = z.strictObject({
  name: text(2, 80),
  description: longText(0, 500),
  active: z.boolean(),
});

export const skillItemSchema = z.strictObject({
  name: text(1, 60),
  categoryId: idSchema,
  active: z.boolean(),
});

export const auditQuery = z.strictObject({
  action: z.string().max(80).optional(),
  actorId: idSchema.optional(),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export const PLATFORM_SETTING_KEYS = [
  'proposals.dailyLimit',
  'uploads.userQuotaBytes',
  'retention.securityEventsDays',
  'retention.auditLogsDays',
  'retention.accountDeletionGraceDays',
  'retention.notificationsDays',
  'alerts.authFailuresPer5m',
  'alerts.permissionDenialsPer5m',
  'alerts.serverErrorsPer5m',
] as const;
export type PlatformSettingKey = (typeof PLATFORM_SETTING_KEYS)[number];

/** Validation and defaults for every configurable platform setting. */
export const platformSettingSchemas = {
  'proposals.dailyLimit': z.number().int().min(1).max(500),
  'uploads.userQuotaBytes': z
    .number()
    .int()
    .min(10 * 1024 * 1024)
    .max(50 * 1024 * 1024 * 1024),
  'retention.securityEventsDays': z.number().int().min(30).max(3650),
  'retention.auditLogsDays': z.number().int().min(365).max(3650),
  'retention.accountDeletionGraceDays': z.number().int().min(0).max(90),
  'retention.notificationsDays': z.number().int().min(7).max(3650),
  'alerts.authFailuresPer5m': z.number().int().min(1).max(100000),
  'alerts.permissionDenialsPer5m': z.number().int().min(1).max(100000),
  'alerts.serverErrorsPer5m': z.number().int().min(1).max(100000),
} satisfies Record<PlatformSettingKey, z.ZodType<number>>;

export const PLATFORM_SETTING_DEFAULTS: Record<PlatformSettingKey, number> = {
  'proposals.dailyLimit': 20,
  'uploads.userQuotaBytes': 1024 * 1024 * 1024,
  'retention.securityEventsDays': 365,
  'retention.auditLogsDays': 730,
  'retention.accountDeletionGraceDays': 30,
  'retention.notificationsDays': 180,
  'alerts.authFailuresPer5m': 50,
  'alerts.permissionDenialsPer5m': 100,
  'alerts.serverErrorsPer5m': 20,
};

export const updateSettingSchema = z.strictObject({
  value: z.number().int(),
  reason: longText(10, 500),
});
