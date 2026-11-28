import type { RequestHandler } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import type { StaffPermission, UserStatus, Workspace } from '@devlance/shared';
import { auth } from '../../auth/auth.js';
import { prisma } from '../../db/client.js';
import { recordSecurityEvent, SecurityEventType } from '../../services/security-events.js';
import type { Actor } from '../context.js';
import { errors } from '../errors.js';

/** Staff routes require a session no older than this, on top of mandatory TOTP. */
export const STAFF_SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;
/** Destructive staff actions and sensitive account actions require re-authentication within this window. */
export const FRESH_SESSION_MAX_AGE_MS = 10 * 60 * 1000;

/**
 * Resolves the session (if any) into `req.ctx.actor`. Never rejects on its own: access rules are
 * applied by `authorize`, so public routes can still personalise responses for signed-in users.
 * The user row is re-read on every request; nothing about the user's status or permissions is
 * trusted from the cookie.
 */
export const loadActor: RequestHandler = async (req, _res, next) => {
  try {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) return next();
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        status: true,
        twoFactorEnabled: true,
        activeWorkspace: true,
        clientProfile: { select: { userId: true } },
        freelancerProfile: { select: { userId: true } },
      },
    });
    if (!user) return next();
    const actor: Actor = {
      userId: user.id,
      sessionId: session.session.id,
      sessionCreatedAt: new Date(session.session.createdAt),
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      status: user.status as UserStatus,
      twoFactorEnabled: user.twoFactorEnabled,
      activeWorkspace: (user.activeWorkspace as Workspace | null) ?? null,
      isClient: user.clientProfile !== null,
      isFreelancer: user.freelancerProfile !== null,
    };
    req.ctx.actor = actor;
    next();
  } catch (error) {
    next(error);
  }
};

export type Access =
  | { kind: 'public' }
  | { kind: 'authenticated'; allowUnverified?: boolean; fresh?: boolean }
  | { kind: 'capability'; capability: 'client' | 'freelancer' }
  | { kind: 'staff'; permission: StaffPermission; fresh?: boolean };

async function loadStaffPermissions(userId: string): Promise<Set<StaffPermission>> {
  const rows = await prisma.staffRolePermission.findMany({
    where: { role: { holders: { some: { userId } } } },
    select: { permission: true },
  });
  return new Set(rows.map((r) => r.permission as StaffPermission));
}

function deny(
  reqMeta: { userId: string | null; ip: string | null; requestId: string; path: string },
  reason: string,
) {
  void recordSecurityEvent({
    type: SecurityEventType.PERMISSION_DENIED,
    userId: reqMeta.userId,
    ip: reqMeta.ip,
    requestId: reqMeta.requestId,
    metadata: { path: reqMeta.path, reason },
  });
}

/**
 * Enforces a route's access descriptor in the order required by Octacer check 4:
 * authentication → account status → (email verification) → capability / staff permission.
 * Resource ownership and state transitions are checked afterwards by the service.
 */
export function authorize(access: Access): RequestHandler {
  return async (req, _res, next) => {
    try {
      if (access.kind === 'public') return next();
      const actor = req.ctx.actor;
      const meta = {
        userId: actor?.userId ?? null,
        ip: req.ctx.ip,
        requestId: req.ctx.requestId,
        path: req.route?.path ?? req.path,
      };
      if (!actor) return next(errors.unauthenticated());
      if (actor.status !== 'ACTIVE') {
        deny(meta, 'account-status');
        return next(errors.suspended());
      }
      const allowUnverified = access.kind === 'authenticated' && access.allowUnverified;
      if (!actor.emailVerified && !allowUnverified) return next(errors.emailNotVerified());

      const fresh = (access.kind === 'authenticated' || access.kind === 'staff') && access.fresh;
      if (fresh && Date.now() - actor.sessionCreatedAt.getTime() > FRESH_SESSION_MAX_AGE_MS) {
        return next(errors.reauthRequired());
      }

      if (access.kind === 'capability') {
        const has = access.capability === 'client' ? actor.isClient : actor.isFreelancer;
        if (!has) return next(errors.capabilityRequired(access.capability));
      }

      if (access.kind === 'staff') {
        actor.staffPermissions ??= await loadStaffPermissions(actor.userId);
        if (!actor.staffPermissions.has(access.permission)) {
          deny(meta, `missing:${access.permission}`);
          // Staff routes answer 404 to non-staff so their existence is not advertised.
          return next(
            actor.staffPermissions.size === 0 ? errors.notFound('page') : errors.forbidden(),
          );
        }
        if (!actor.twoFactorEnabled) return next(errors.mfaRequired());
        if (Date.now() - actor.sessionCreatedAt.getTime() > STAFF_SESSION_MAX_AGE_MS) {
          return next(errors.reauthRequired());
        }
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
