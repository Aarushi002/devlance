import type { Request } from 'express';
import type { StaffPermission, UserStatus, Workspace } from '@devlance/shared';

/** The authenticated principal for a request, loaded from the database on every request. */
export interface Actor {
  userId: string;
  sessionId: string;
  sessionCreatedAt: Date;
  name: string;
  email: string;
  emailVerified: boolean;
  status: UserStatus;
  twoFactorEnabled: boolean;
  activeWorkspace: Workspace | null;
  isClient: boolean;
  isFreelancer: boolean;
  /** Loaded lazily for staff routes only. */
  staffPermissions?: Set<StaffPermission>;
}

export interface RequestContext {
  requestId: string;
  ip: string | null;
  userAgent: string | null;
  actor: Actor | null;
}

declare module 'express-serve-static-core' {
  interface Request {
    ctx: RequestContext;
  }
}

export function requestMeta(req: Request) {
  return { requestId: req.ctx.requestId, ip: req.ctx.ip, userAgent: req.ctx.userAgent };
}
