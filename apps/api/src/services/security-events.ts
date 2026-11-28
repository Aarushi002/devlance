import { prisma } from '../db/client.js';
import { logger } from '../lib/logger.js';

/** Security-relevant events (Octacer check 14). Stored append-only; never contain secrets. */
export const SecurityEventType = {
  SIGN_IN_SUCCESS: 'SIGN_IN_SUCCESS',
  SIGN_IN_FAILURE: 'SIGN_IN_FAILURE',
  SIGN_IN_BLOCKED: 'SIGN_IN_BLOCKED',
  SIGN_UP: 'SIGN_UP',
  SIGN_OUT: 'SIGN_OUT',
  PASSWORD_RESET_REQUESTED: 'PASSWORD_RESET_REQUESTED',
  PASSWORD_RESET_COMPLETED: 'PASSWORD_RESET_COMPLETED',
  PASSWORD_CHANGED: 'PASSWORD_CHANGED',
  EMAIL_CHANGE_REQUESTED: 'EMAIL_CHANGE_REQUESTED',
  EMAIL_VERIFIED: 'EMAIL_VERIFIED',
  TWO_FACTOR_CHANGED: 'TWO_FACTOR_CHANGED',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  CSRF_REJECTED: 'CSRF_REJECTED',
  RATE_LIMITED: 'RATE_LIMITED',
  UPLOAD_REJECTED: 'UPLOAD_REJECTED',
  ROLE_CHANGED: 'ROLE_CHANGED',
  ACCOUNT_SUSPENDED: 'ACCOUNT_SUSPENDED',
  ACCOUNT_REACTIVATED: 'ACCOUNT_REACTIVATED',
  ACCOUNT_DELETION_REQUESTED: 'ACCOUNT_DELETION_REQUESTED',
  SOCKET_REJECTED: 'SOCKET_REJECTED',
  SPAM_SUSPECTED: 'SPAM_SUSPECTED',
  SECURITY_ALERT: 'SECURITY_ALERT',
} as const;
export type SecurityEventType = (typeof SecurityEventType)[keyof typeof SecurityEventType];

export interface SecurityEventInput {
  type: SecurityEventType;
  userId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
}

/**
 * Records an event. Failures are logged but never thrown: security logging must not turn into a
 * way to break the request that triggered it.
 */
export async function recordSecurityEvent(event: SecurityEventInput): Promise<void> {
  try {
    await prisma.securityEvent.create({
      data: {
        type: event.type,
        userId: event.userId ?? null,
        ip: event.ip?.slice(0, 64) ?? null,
        userAgent: event.userAgent?.slice(0, 500) ?? null,
        requestId: event.requestId ?? null,
        metadata: event.metadata ?? {},
      },
    });
  } catch (error) {
    logger.error({ err: error, type: event.type }, 'failed to record security event');
  }
  logger.info(
    { securityEvent: event.type, userId: event.userId, requestId: event.requestId },
    'security event',
  );
}
