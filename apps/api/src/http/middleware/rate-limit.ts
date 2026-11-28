import type { RequestHandler } from 'express';
import pg from 'pg';
import {
  RateLimiterMemory,
  RateLimiterPostgres,
  RateLimiterRes,
  type RateLimiterAbstract,
} from 'rate-limiter-flexible';
import { env, isTest } from '../../config/env.js';
import { logger } from '../../lib/logger.js';
import { recordSecurityEvent, SecurityEventType } from '../../services/security-events.js';
import { errors } from '../errors.js';

/**
 * Application rate limits (Better Auth limits its own endpoints separately). Counters live in
 * PostgreSQL (`rate_limit_counters`) so limits hold across multiple API instances without Redis.
 * Keys combine the bucket with the user id when signed in, otherwise the client IP.
 */
export interface RateLimitRule {
  points: number;
  durationSeconds: number;
}

export const rateLimits = {
  global: { points: 300, durationSeconds: 60 },
  search: { points: 60, durationSeconds: 60 },
  write: { points: 60, durationSeconds: 60 },
  jobCreate: { points: 10, durationSeconds: 86_400 },
  proposalBurst: { points: 5, durationSeconds: 60 },
  award: { points: 10, durationSeconds: 3_600 },
  invite: { points: 30, durationSeconds: 86_400 },
  message: { points: 30, durationSeconds: 60 },
  messageDaily: { points: 500, durationSeconds: 86_400 },
  upload: { points: 30, durationSeconds: 3_600 },
  download: { points: 120, durationSeconds: 3_600 },
  report: { points: 10, durationSeconds: 86_400 },
  review: { points: 5, durationSeconds: 86_400 },
  contact: { points: 3, durationSeconds: 3_600 },
  sensitive: { points: 3, durationSeconds: 3_600 },
  export: { points: 1, durationSeconds: 86_400 },
  admin: { points: 120, durationSeconds: 60 },
  socket: { points: 20, durationSeconds: 10 },
} satisfies Record<string, RateLimitRule>;
export type RateLimitName = keyof typeof rateLimits;

let pool: pg.Pool | null = null;
const limiters = new Map<RateLimitName, RateLimiterAbstract>();

function getLimiter(name: RateLimitName): RateLimiterAbstract {
  const existing = limiters.get(name);
  if (existing) return existing;
  pool ??= new pg.Pool({ connectionString: env.DATABASE_URL, max: 3 });
  const rule = rateLimits[name];
  const limiter = new RateLimiterPostgres({
    storeClient: pool,
    storeType: 'pool',
    tableName: 'rate_limit_counters',
    tableCreated: true,
    keyPrefix: name,
    points: rule.points,
    duration: rule.durationSeconds,
    // If the store is unavailable, fall back to a per-instance in-memory limit rather than
    // either failing open or taking the API down.
    insuranceLimiter: new RateLimiterMemory({
      points: rule.points,
      duration: rule.durationSeconds,
    }),
    clearExpiredByTimeout: false,
  });
  limiters.set(name, limiter);
  return limiter;
}

/** Consume one point; throws AppError(429) when exhausted. Usable from services and sockets. */
export async function consume(
  name: RateLimitName,
  key: string,
  meta?: { userId?: string | null; ip?: string | null; requestId?: string },
): Promise<void> {
  if (isTest && process.env['DEVLANCE_TEST_RATE_LIMITS'] !== '1') return;
  try {
    await getLimiter(name).consume(key);
  } catch (error) {
    if (error instanceof RateLimiterRes) {
      void recordSecurityEvent({
        type: SecurityEventType.RATE_LIMITED,
        userId: meta?.userId ?? null,
        ip: meta?.ip ?? null,
        requestId: meta?.requestId ?? null,
        metadata: { bucket: name },
      });
      const retryAfter = Math.max(1, Math.ceil(error.msBeforeNext / 1000));
      throw Object.assign(errors.rateLimited(), { retryAfter });
    }
    // Store failure: log and allow, so a rate-limit table problem cannot take the API down.
    logger.error({ err: error, bucket: name }, 'rate limiter store failure');
  }
}

export function rateLimit(name: RateLimitName): RequestHandler {
  return (req, _res, next) => {
    const actor = req.ctx.actor;
    const key = actor ? `u:${actor.userId}` : `ip:${req.ctx.ip ?? 'unknown'}`;
    consume(name, key, {
      userId: actor?.userId ?? null,
      ip: req.ctx.ip,
      requestId: req.ctx.requestId,
    })
      .then(() => next())
      .catch(next);
  };
}

export async function closeRateLimitPool(): Promise<void> {
  await pool?.end();
  pool = null;
}
