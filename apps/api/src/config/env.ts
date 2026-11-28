import { z } from 'zod';

/**
 * Environment configuration, validated once at startup (Octacer check 7). The process refuses to
 * start with missing or malformed configuration rather than running in a half-configured,
 * potentially insecure state. Secrets are never logged: only key names appear in errors.
 */
const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const url = z.url();
const origin = url.refine((value) => new URL(value).origin === value.replace(/\/$/, ''), {
  message: 'Must be an origin (scheme://host[:port]) without a path',
});

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),

    API_PUBLIC_URL: url,
    WEB_ORIGIN: origin,

    DATABASE_URL: z.string().startsWith('postgres'),
    WORKER_DATABASE_URL: z.string().startsWith('postgres').optional(),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),

    BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET must be at least 32 characters'),
    GOOGLE_CLIENT_ID: z.string().optional().default(''),
    GOOGLE_CLIENT_SECRET: z.string().optional().default(''),

    S3_ENDPOINT: url,
    S3_PUBLIC_ENDPOINT: url.optional(),
    S3_REGION: z.string().min(1).default('auto'),
    S3_BUCKET: z.string().min(3).max(63),
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    S3_FORCE_PATH_STYLE: bool,

    EMAIL_TRANSPORT: z.enum(['smtp', 'resend', 'relay', 'log']).default('smtp'),
    // Signed HTTPS relay (api/mail-relay.js on Vercel) for hosts that block outbound SMTP.
    MAIL_RELAY_URL: url.optional(),
    MAIL_RELAY_SECRET: z.string().optional().default(''),
    SMTP_URL: z.string().optional().default(''),
    RESEND_API_KEY: z.string().optional().default(''),
    EMAIL_FROM: z.string().min(3),

    // `disabled` only on hosting without room for ClamAV: uploads are then limited to raster images.
    FILE_SCANNING: z.enum(['clamav', 'disabled']).default('clamav'),
    CLAMAV_HOST: z.string().default('localhost'),
    CLAMAV_PORT: z.coerce.number().int().default(3310),

    SENTRY_DSN: z.string().optional().default(''),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      for (const key of ['API_PUBLIC_URL', 'WEB_ORIGIN'] as const) {
        if (!env[key].startsWith('https://')) {
          ctx.addIssue({ code: 'custom', path: [key], message: 'must use https in production' });
        }
      }
      // Production email: Resend (needs an owned domain), SMTP over implicit TLS (smtps://), or the
      // signed HTTPS relay when the host blocks SMTP ports.
      if (env.EMAIL_TRANSPORT === 'log') {
        ctx.addIssue({
          code: 'custom',
          path: ['EMAIL_TRANSPORT'],
          message: 'must be "resend", "smtp" or "relay" in production',
        });
      }
      if (env.EMAIL_TRANSPORT === 'smtp' && !env.SMTP_URL.startsWith('smtps://')) {
        ctx.addIssue({
          code: 'custom',
          path: ['SMTP_URL'],
          message: 'must use smtps:// (TLS) in production',
        });
      }
      if (/change[-_]?me|replace-with|local_/i.test(env.BETTER_AUTH_SECRET)) {
        ctx.addIssue({
          code: 'custom',
          path: ['BETTER_AUTH_SECRET'],
          message: 'looks like a placeholder',
        });
      }
    }
    if (env.EMAIL_TRANSPORT === 'smtp' && !env.SMTP_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_URL'],
        message: 'required when EMAIL_TRANSPORT=smtp',
      });
    }
    if (env.EMAIL_TRANSPORT === 'resend' && !env.RESEND_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['RESEND_API_KEY'],
        message: 'required when EMAIL_TRANSPORT=resend',
      });
    }
    if (env.EMAIL_TRANSPORT === 'relay') {
      if (!env.MAIL_RELAY_URL) {
        ctx.addIssue({
          code: 'custom',
          path: ['MAIL_RELAY_URL'],
          message: 'required when EMAIL_TRANSPORT=relay',
        });
      } else if (env.NODE_ENV === 'production' && !env.MAIL_RELAY_URL.startsWith('https://')) {
        ctx.addIssue({ code: 'custom', path: ['MAIL_RELAY_URL'], message: 'must use https' });
      }
      if (env.MAIL_RELAY_SECRET.length < 32) {
        ctx.addIssue({
          code: 'custom',
          path: ['MAIL_RELAY_SECRET'],
          message: 'must be at least 32 characters when EMAIL_TRANSPORT=relay',
        });
      }
    }
    if (Boolean(env.GOOGLE_CLIENT_ID) !== Boolean(env.GOOGLE_CLIENT_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        path: ['GOOGLE_CLIENT_ID'],
        message: 'set both Google credentials or neither',
      });
    }
  });

export type Env = z.infer<typeof schema>;

function load(): Env {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    // Only variable names and validation messages are printed, never values.
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return parsed.data;
}

export const env = load();
export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
export const googleAuthEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
