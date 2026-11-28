import { createHash, randomUUID } from 'node:crypto';
import { brand } from '@devlance/shared';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from 'better-auth/api';
import { twoFactor } from 'better-auth/plugins';
import { env, googleAuthEnabled, isProduction } from '../config/env.js';
import { prisma } from '../db/client.js';
import { enqueue } from '../jobs/queue.js';
import { logger } from '../lib/logger.js';
import { renderEmail } from '../services/email.js';
import { recordSecurityEvent, SecurityEventType } from '../services/security-events.js';

/**
 * Authentication is delegated to Better Auth (ADR-004). This file only configures it: no password
 * hashing, token generation or TOTP logic is implemented here.
 */

const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const SESSION_REFRESH_SECONDS = 24 * 60 * 60;
/** Sensitive actions (password/email change, account deletion) require a session this fresh. */
const FRESH_SESSION_SECONDS = 10 * 60;
const VERIFY_EMAIL_TTL_SECONDS = 24 * 60 * 60;
const RESET_PASSWORD_TTL_SECONDS = 60 * 60;

const emailFingerprint = (email: string) =>
  createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 16);

function clientIp(request?: Request): string | null {
  return (
    request?.headers.get('cf-connecting-ip') ??
    request?.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    null
  );
}

/** Links in emails point at the web app, which calls the API; never at an arbitrary origin. */
function webLink(path: string, token: string): string {
  const url = new URL(path, env.WEB_ORIGIN);
  url.searchParams.set('token', token);
  return url.toString();
}

async function queueEmail(message: ReturnType<typeof renderEmail>): Promise<void> {
  // Queued (not sent inline) so auth responses take the same time whether or not mail is sent,
  // and so provider outages are retried instead of failing the request.
  await enqueue('email.send', message);
}

export const auth = betterAuth({
  appName: brand.name,
  baseURL: env.API_PUBLIC_URL,
  basePath: '/api/auth',
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.WEB_ORIGIN],
  telemetry: { enabled: false },
  database: prismaAdapter(prisma, { provider: 'postgresql' }),

  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    autoSignIn: false,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: RESET_PASSWORD_TTL_SECONDS,
    sendResetPassword: async ({ user, token }, request) => {
      await queueEmail(
        renderEmail({
          to: user.email,
          subject: `Reset your ${brand.name} password`,
          greetingName: user.name,
          paragraphs: [
            'We received a request to reset the password for your account.',
            'This link works once and expires in one hour. If you did not ask for this, you can ignore this email: your password will not change.',
          ],
          action: { label: 'Choose a new password', url: webLink('/reset-password', token) },
        }),
      );
      await recordSecurityEvent({
        type: SecurityEventType.PASSWORD_RESET_REQUESTED,
        userId: user.id,
        ip: clientIp(request),
      });
    },
    onPasswordReset: async ({ user }, request) => {
      await recordSecurityEvent({
        type: SecurityEventType.PASSWORD_RESET_COMPLETED,
        userId: user.id,
        ip: clientIp(request),
      });
      await queueEmail(
        renderEmail({
          to: user.email,
          subject: `Your ${brand.name} password was changed`,
          greetingName: user.name,
          paragraphs: [
            'The password for your account was just reset and all other sessions were signed out.',
            `If this was not you, contact ${brand.company.supportEmail} immediately.`,
          ],
        }),
      );
    },
    // Same response for existing and new emails (enumeration protection). Tell the real owner.
    onExistingUserSignUp: async ({ user }) => {
      await queueEmail(
        renderEmail({
          to: user.email,
          subject: `Someone tried to create a ${brand.name} account with your email`,
          greetingName: user.name,
          paragraphs: [
            'Someone tried to register a new account using this email address. You already have an account, so nothing was changed.',
            'If you forgot your password, use "Forgot password" on the sign-in page.',
          ],
        }),
      );
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: false,
    expiresIn: VERIFY_EMAIL_TTL_SECONDS,
    sendVerificationEmail: async ({ user, token }) => {
      await queueEmail(
        renderEmail({
          to: user.email,
          subject: `Confirm your email for ${brand.name}`,
          greetingName: user.name,
          paragraphs: [
            'Confirm this email address to finish setting up your account.',
            'The link expires in 24 hours.',
          ],
          action: { label: 'Confirm email address', url: webLink('/verify-email', token) },
          footnote: 'If you did not create an account, you can ignore this email.',
        }),
      );
    },
    afterEmailVerification: async (user) => {
      await recordSecurityEvent({ type: SecurityEventType.EMAIL_VERIFIED, userId: user.id });
    },
  },

  socialProviders: googleAuthEnabled
    ? {
        google: {
          clientId: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
          prompt: 'select_account',
        },
      }
    : {},

  account: {
    accountLinking: {
      enabled: true,
      // Link a Google identity to an existing account only when Google vouches for the email.
      trustedProviders: ['google'],
    },
  },

  user: {
    additionalFields: {
      // None of these can be supplied by a client (`input: false`): mass-assignment protection.
      status: { type: 'string', required: false, defaultValue: 'ACTIVE', input: false },
      primaryRole: { type: 'string', required: false, input: false },
      activeWorkspace: { type: 'string', required: false, input: false },
    },
    changeEmail: {
      enabled: true,
      sendChangeEmailConfirmation: async ({ user, newEmail, token }) => {
        await queueEmail(
          renderEmail({
            to: user.email,
            subject: `Confirm the email change for your ${brand.name} account`,
            greetingName: user.name,
            paragraphs: [
              `A request was made to change your account email to ${newEmail}.`,
              'Approve it with the link below. If you did not request this, ignore this email and consider changing your password.',
            ],
            action: { label: 'Approve email change', url: webLink('/verify-email', token) },
          }),
        );
        await recordSecurityEvent({
          type: SecurityEventType.EMAIL_CHANGE_REQUESTED,
          userId: user.id,
        });
      },
    },
    // Account deletion uses our own grace-period workflow (users module), not a hard delete.
    deleteUser: { enabled: false },
  },

  session: {
    expiresIn: SESSION_TTL_SECONDS,
    updateAge: SESSION_REFRESH_SECONDS,
    freshAge: FRESH_SESSION_SECONDS,
    // No cookie cache: every request reads the session row, so revocation is immediate.
    cookieCache: { enabled: false },
  },

  rateLimit: {
    enabled: true,
    storage: 'database',
    window: 60,
    max: 60,
    customRules: {
      '/sign-in/email': { window: 60, max: 5 },
      '/sign-up/email': { window: 3600, max: 5 },
      '/request-password-reset': { window: 3600, max: 3 },
      '/reset-password': { window: 3600, max: 5 },
      '/send-verification-email': { window: 3600, max: 3 },
      '/change-email': { window: 3600, max: 3 },
      '/change-password': { window: 3600, max: 5 },
    },
  },

  advanced: {
    cookiePrefix: 'devlance',
    useSecureCookies: isProduction,
    defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', path: '/' },
    ipAddress: {
      ipAddressHeaders: env.TRUST_PROXY_HOPS > 0 ? ['cf-connecting-ip', 'x-forwarded-for'] : [],
    },
    database: { generateId: () => randomUUID() },
  },

  plugins: [
    twoFactor({
      issuer: brand.name,
    }),
  ],

  databaseHooks: {
    session: {
      create: {
        // Universal gate: no session is ever created for a suspended, deleted or deleting
        // account, whatever the sign-in method (password, Google, after verification).
        before: async (session) => {
          const user = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { status: true },
          });
          if (!user || user.status !== 'ACTIVE') {
            await recordSecurityEvent({
              type: SecurityEventType.SIGN_IN_BLOCKED,
              userId: session.userId,
            });
            throw new APIError('FORBIDDEN', {
              message: 'This account cannot sign in. Contact support for help.',
            });
          }
        },
        after: async (session) => {
          await recordSecurityEvent({
            type: SecurityEventType.SIGN_IN_SUCCESS,
            userId: session.userId,
            ip: session.ipAddress ?? null,
            userAgent: session.userAgent ?? null,
          });
        },
      },
    },
    user: {
      create: {
        after: async (user) => {
          await recordSecurityEvent({ type: SecurityEventType.SIGN_UP, userId: user.id });
        },
      },
    },
  },

  hooks: {
    // Staff must keep two-factor authentication enabled while they hold any staff role.
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== '/two-factor/disable') return;
      const session = await getSessionFromCtx(ctx);
      if (!session) return;
      const staff = await prisma.userStaffRole.count({ where: { userId: session.user.id } });
      if (staff > 0) {
        throw new APIError('FORBIDDEN', {
          message: 'Administrators must keep two-factor authentication enabled.',
        });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      const returned = ctx.context.returned;
      if (ctx.path === '/sign-in/email' && isAPIError(returned)) {
        const body = (ctx.body ?? {}) as { email?: unknown };
        await recordSecurityEvent({
          type: SecurityEventType.SIGN_IN_FAILURE,
          ip: clientIp(ctx.request),
          userAgent: ctx.request?.headers.get('user-agent') ?? null,
          metadata: {
            reason: String(returned.status),
            // A truncated hash correlates attempts against one account without storing the email.
            account: typeof body.email === 'string' ? emailFingerprint(body.email) : null,
          },
        });
      }
      // The HttpOnly cookie is the only credential the web app uses. Remove the session token
      // Better Auth also places in JSON bodies so page scripts can never read it.
      if (
        [
          '/sign-in/email',
          '/sign-up/email',
          '/verify-email',
          '/two-factor/verify-totp',
          '/two-factor/verify-backup-code',
        ].includes(ctx.path) &&
        returned !== null &&
        typeof returned === 'object' &&
        !isAPIError(returned) &&
        'token' in returned
      ) {
        return ctx.json({ ...(returned as Record<string, unknown>), token: null });
      }
      if (ctx.path === '/change-password' && !isAPIError(returned)) {
        const userId = ctx.context.session?.user.id ?? null;
        await recordSecurityEvent({ type: SecurityEventType.PASSWORD_CHANGED, userId });
      }
      if (
        ctx.path.startsWith('/two-factor/') &&
        !isAPIError(returned) &&
        /enable|disable/.test(ctx.path)
      ) {
        await recordSecurityEvent({
          type: SecurityEventType.TWO_FACTOR_CHANGED,
          userId: ctx.context.session?.user.id ?? null,
          metadata: { action: ctx.path },
        });
      }
    }),
  },

  logger: {
    log: (level, message) => {
      const target = level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'debug';
      logger[target]({ component: 'better-auth' }, message);
    },
  },
});

export type AuthSession = NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;
