import express, { type Express } from 'express';
import { pinoHttp } from 'pino-http';
import { toNodeHandler } from 'better-auth/node';
import { auth } from './auth/auth.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { errorHandler, notFoundHandler } from './http/error-handler.js';
import { loadActor } from './http/middleware/authenticate.js';
import { rateLimit } from './http/middleware/rate-limit.js';
import { requestContext } from './http/middleware/request-context.js';
import {
  corsPolicy,
  csrfProtection,
  noStore,
  permissionsPolicy,
  requireJson,
  securityHeaders,
} from './http/middleware/security.js';
import { apiRouter } from './modules/index.js';

/** JSON bodies are small by design: files go straight to object storage via presigned URLs. */
const JSON_BODY_LIMIT = '100kb';

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  // Trust exactly the configured number of proxy hops (Render/Cloudflare) so req.ip is the
  // client address and cannot be spoofed with a forged X-Forwarded-For header.
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.set('query parser', 'simple');

  app.use(requestContext);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).ctx.requestId,
      customProps: (req) => ({ userId: (req as express.Request).ctx?.actor?.userId }),
      serializers: {
        req: (req: { method: string; url: string }) => ({
          method: req.method,
          url: req.url.split('?')[0],
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      autoLogging: { ignore: (req) => req.url === '/api/v1/health' },
    }),
  );
  app.use(securityHeaders, permissionsPolicy, corsPolicy, noStore);

  // Better Auth must be mounted before the JSON body parser (its documented requirement).
  // Its own origin checks, CSRF protection and rate limits apply to these routes.
  app.all('/api/auth/*splat', rateLimit('global'), toNodeHandler(auth));

  app.use(
    '/api/v1',
    csrfProtection,
    requireJson,
    express.json({ limit: JSON_BODY_LIMIT, strict: true }),
  );
  app.use('/api/v1', loadActor, rateLimit('global'));
  app.use('/api/v1', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
