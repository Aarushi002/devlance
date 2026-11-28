import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ErrorCode } from '@devlance/shared';
import { Prisma } from '../db/client.js';
import { logger } from '../lib/logger.js';
import { AppError, errors } from './errors.js';

export const notFoundHandler: RequestHandler = (_req, _res, next) =>
  next(errors.notFound('endpoint'));

/**
 * Central error handler (Octacer check 12). Responses contain a stable code, a plain message and
 * the request id — never stack traces, SQL, Prisma messages, file paths or configuration.
 * Full diagnostics go to the server log (with redaction applied by the logger).
 */
export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, _next) => {
  const requestId = req.ctx?.requestId;
  let appError: AppError;

  if (error instanceof AppError) {
    appError = error;
  } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    appError = errors.conflict('This already exists.');
  } else if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
    appError = errors.notFound();
  } else if (isBodyParserError(error)) {
    appError =
      error.type === 'entity.too.large'
        ? errors.payloadTooLarge()
        : errors.validation([{ path: '', message: 'Malformed JSON body' }]);
  } else {
    appError = new AppError(
      500,
      ErrorCode.INTERNAL_ERROR,
      'Something went wrong on our side. Please try again.',
    );
  }

  const logPayload = {
    err: error,
    requestId,
    method: req.method,
    path: req.path,
    status: appError.status,
  };
  if (appError.status >= 500) logger.error(logPayload, 'request failed');
  else logger.debug(logPayload, 'request rejected');

  const retryAfter = (error as { retryAfter?: number }).retryAfter;
  if (appError.status === 429 && retryAfter) res.setHeader('Retry-After', String(retryAfter));

  res.status(appError.status).json({
    error: {
      code: appError.code,
      message: appError.message,
      requestId,
      ...(appError.details ? { details: appError.details } : {}),
    },
  });
};

function isBodyParserError(error: unknown): error is { type: string; status: number } {
  return (
    typeof error === 'object' &&
    error !== null &&
    'type' in error &&
    typeof (error as { type: unknown }).type === 'string' &&
    'status' in error
  );
}
