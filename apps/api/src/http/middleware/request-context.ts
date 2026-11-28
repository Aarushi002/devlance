import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

const SAFE_REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

/**
 * Assigns a correlation id (accepting a well-formed upstream one) and exposes it in the
 * `X-Request-Id` response header so users can quote it to support.
 */
export const requestContext: RequestHandler = (req, res, next) => {
  const incoming = req.get('x-request-id');
  const requestId = incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
  req.ctx = {
    requestId,
    // `req.ip` honours the explicitly configured trust-proxy hop count only.
    ip: req.ip ?? null,
    userAgent: req.get('user-agent')?.slice(0, 500) ?? null,
    actor: null,
  };
  res.setHeader('X-Request-Id', requestId);
  next();
};
