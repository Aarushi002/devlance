import type { NextFunction, Request, Response, Router } from 'express';
import type { z } from 'zod';
import type { Actor } from './context.js';
import { errors } from './errors.js';
import { authorize, type Access } from './middleware/authenticate.js';
import { rateLimit, type RateLimitName } from './middleware/rate-limit.js';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type Schema = z.ZodType;
type Infer<S> = S extends z.ZodType ? z.output<S> : undefined;

export interface RouteContext<P, Q, B, A extends Access> {
  req: Request;
  res: Response;
  params: P;
  query: Q;
  body: B;
  /** Non-null for every access kind except `public`. */
  actor: A extends { kind: 'public' } ? Actor | null : Actor;
}

export interface RouteDefinition<PS, QS, BS, A extends Access> {
  method: Method;
  path: string;
  /** Mandatory: there is no default, so a route cannot be added without an access decision. */
  access: A;
  summary: string;
  rateLimit?: RateLimitName | RateLimitName[];
  params?: PS;
  query?: QS;
  body?: BS;
  status?: 200 | 201 | 204;
  handler: (ctx: RouteContext<Infer<PS>, Infer<QS>, Infer<BS>, A>) => Promise<unknown>;
}

/** Registry used by the route-coverage test and the OpenAPI generator. */
export const routeRegistry: {
  method: Method;
  path: string;
  access: Access;
  summary: string;
  mount: string;
}[] = [];

function parse<S extends Schema | undefined>(schema: S, value: unknown): Infer<S> {
  if (!schema) return undefined as Infer<S>;
  const result = schema.safeParse(value);
  if (!result.success) {
    throw errors.validation(
      result.error.issues.slice(0, 20).map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    );
  }
  return result.data as Infer<S>;
}

export function defineRoute<
  PS extends Schema | undefined = undefined,
  QS extends Schema | undefined = undefined,
  BS extends Schema | undefined = undefined,
  A extends Access = Access,
>(router: Router & { mountPath?: string }, def: RouteDefinition<PS, QS, BS, A>): void {
  const limits = def.rateLimit
    ? Array.isArray(def.rateLimit)
      ? def.rateLimit
      : [def.rateLimit]
    : [];
  const run = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const params = parse(def.params, req.params) as Infer<PS>;
      const query = parse(def.query, req.query) as Infer<QS>;
      // Body schemas are strict objects; a missing body is validated as {} so required fields fail.
      const body = parse(def.body, def.body ? (req.body ?? {}) : undefined) as Infer<BS>;
      const result = await def.handler({
        req,
        res,
        params,
        query,
        body,
        actor: req.ctx.actor as RouteContext<Infer<PS>, Infer<QS>, Infer<BS>, A>['actor'],
      });
      if (res.headersSent) return;
      const status = def.status ?? 200;
      if (status === 204) res.status(204).end();
      else res.status(status).json({ data: result ?? null });
    } catch (error) {
      next(error);
    }
  };
  // Order: authorize (authn, status, capability/permission) → rate limit → validate+handle.
  router[def.method](
    def.path,
    authorize(def.access),
    ...limits.map((name) => rateLimit(name)),
    run,
  );
  routeRegistry.push({
    method: def.method,
    path: def.path,
    access: def.access,
    summary: def.summary,
    mount: router.mountPath ?? '',
  });
}

/** Creates a router whose registered routes are recorded under `mountPath` in the registry. */
export function moduleRouter(
  express: { Router: () => Router },
  mountPath: string,
): Router & { mountPath: string } {
  return Object.assign(express.Router(), { mountPath });
}
