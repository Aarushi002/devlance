import { ErrorCode } from '@devlance/shared';

/**
 * Expected, user-facing failures. Anything else that reaches the error handler is treated as an
 * internal error: logged in full on the server, returned as a generic message to the client.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const errors = {
  validation: (details: { path: string; message: string }[]) =>
    new AppError(400, ErrorCode.VALIDATION_FAILED, 'Some fields need attention.', details),
  unauthenticated: () =>
    new AppError(401, ErrorCode.UNAUTHENTICATED, 'Please sign in to continue.'),
  forbidden: (message = 'You do not have access to this resource.') =>
    new AppError(403, ErrorCode.FORBIDDEN, message),
  suspended: () =>
    new AppError(
      403,
      ErrorCode.ACCOUNT_SUSPENDED,
      'This account is suspended. Contact support for help.',
    ),
  emailNotVerified: () =>
    new AppError(403, ErrorCode.EMAIL_NOT_VERIFIED, 'Verify your email address to continue.'),
  mfaRequired: () =>
    new AppError(
      403,
      ErrorCode.MFA_REQUIRED,
      'Enable two-factor authentication to use administrator tools.',
    ),
  reauthRequired: () =>
    new AppError(403, ErrorCode.REAUTH_REQUIRED, 'Please sign in again to confirm this action.'),
  capabilityRequired: (capability: 'client' | 'freelancer') =>
    new AppError(
      403,
      ErrorCode.CAPABILITY_REQUIRED,
      capability === 'client'
        ? 'Set up your client profile to do this.'
        : 'Set up your freelancer profile to do this.',
    ),
  profileIncomplete: () =>
    new AppError(
      403,
      ErrorCode.PROFILE_INCOMPLETE,
      'Complete your profile before submitting proposals.',
    ),
  notFound: (what = 'resource') =>
    new AppError(404, ErrorCode.NOT_FOUND, `The requested ${what} was not found.`),
  invalidTransition: (message = 'This action is not available in the current state.') =>
    new AppError(409, ErrorCode.INVALID_STATE_TRANSITION, message),
  conflict: (message: string) => new AppError(409, ErrorCode.CONFLICT, message),
  limitReached: (message: string) => new AppError(422, ErrorCode.LIMIT_REACHED, message),
  rateLimited: () =>
    new AppError(429, ErrorCode.RATE_LIMITED, 'Too many requests. Please wait and try again.'),
  unsupportedMediaType: () =>
    new AppError(415, ErrorCode.UNSUPPORTED_MEDIA_TYPE, 'This request format is not supported.'),
  payloadTooLarge: () =>
    new AppError(413, ErrorCode.PAYLOAD_TOO_LARGE, 'The request is too large.'),
  unavailable: () =>
    new AppError(503, ErrorCode.SERVICE_UNAVAILABLE, 'The service is temporarily unavailable.'),
};
