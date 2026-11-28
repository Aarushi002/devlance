import cors from 'cors';
import type { RequestHandler } from 'express';
import helmet from 'helmet';
import { env, isProduction } from '../../config/env.js';
import { recordSecurityEvent, SecurityEventType } from '../../services/security-events.js';
import { errors } from '../errors.js';

/**
 * The API only serves JSON, so its CSP forbids everything. The web app has its own CSP set by
 * the static host (see apps/web/public/_headers).
 */
export const securityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
    },
  },
  crossOriginResourcePolicy: { policy: 'same-site' },
  referrerPolicy: { policy: 'no-referrer' },
  strictTransportSecurity: isProduction
    ? { maxAge: 63_072_000, includeSubDomains: true, preload: false }
    : false,
  xFrameOptions: { action: 'deny' },
});

export const permissionsPolicy: RequestHandler = (_req, res, next) => {
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  );
  next();
};

/** Credentialed CORS restricted to the single web origin (never a wildcard). */
export const corsPolicy = cors({
  origin: (origin, callback) => callback(null, origin === env.WEB_ORIGIN),
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'X-Request-Id'],
  exposedHeaders: ['X-Request-Id', 'Retry-After'],
  maxAge: 600,
});

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF defence for cookie-authenticated requests (ADR-006):
 *  1. Unsafe methods must carry an Origin header equal to the web origin (browsers always send
 *     Origin on cross-origin and same-origin unsafe requests), or, where Origin is absent,
 *     Fetch Metadata must say the request is same-origin/same-site.
 *  2. Bodies must be JSON (see requireJson), which a cross-site form cannot produce without a
 *     CORS preflight that the allowlist above rejects.
 */
export const csrfProtection: RequestHandler = (req, _res, next) => {
  if (!UNSAFE.has(req.method)) return next();
  const origin = req.get('origin');
  const fetchSite = req.get('sec-fetch-site');
  const allowed =
    origin !== undefined
      ? origin === env.WEB_ORIGIN || origin === new URL(env.API_PUBLIC_URL).origin
      : fetchSite === undefined ||
        fetchSite === 'same-origin' ||
        fetchSite === 'same-site' ||
        fetchSite === 'none';
  if (allowed) return next();
  void recordSecurityEvent({
    type: SecurityEventType.CSRF_REJECTED,
    ip: req.ctx.ip,
    userAgent: req.ctx.userAgent,
    requestId: req.ctx.requestId,
    metadata: { path: req.path, origin: origin ?? null },
  });
  next(errors.forbidden('Request origin not allowed.'));
};

/** Request bodies must be JSON; anything else is rejected before parsing. */
export const requireJson: RequestHandler = (req, _res, next) => {
  if (!UNSAFE.has(req.method)) return next();
  const length = Number(req.get('content-length') ?? '0');
  const hasBody = length > 0 || req.get('transfer-encoding') !== undefined;
  if (!hasBody) return next();
  if (!req.is('application/json')) return next(errors.unsupportedMediaType());
  next();
};

/** API responses are private and must never be cached by shared caches. */
export const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  next();
};
