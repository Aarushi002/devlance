import type { Server as HttpServer } from 'node:http';
import { fromNodeHeaders } from 'better-auth/node';
import { Server, type Socket } from 'socket.io';
import { auth } from '../auth/auth.js';
import { env } from '../config/env.js';
import { prisma } from '../db/client.js';
import { consume } from '../http/middleware/rate-limit.js';
import { logger } from '../lib/logger.js';
import { recordSecurityEvent, SecurityEventType } from '../services/security-events.js';

/**
 * Authenticated real-time channel (docs/security/access-control-matrix.md §6).
 *  - The handshake must carry a valid session cookie and an allowlisted Origin.
 *  - The server joins each socket to `user:{id}` only; clients cannot join rooms.
 *  - Every inbound event re-validates the session (cached ≤ 30 s) and is rate limited.
 *  - Unknown events are rejected and logged.
 */
export interface SocketData {
  userId: string;
  sessionToken: string;
  validatedAt: number;
}

type InboundHandler = (socket: Socket, payload: unknown) => Promise<void>;
const handlers = new Map<string, InboundHandler>();
let io: Server | null = null;

const REVALIDATE_MS = 30_000;

/** Modules register their inbound events here (e.g. conversation:typing). */
export function registerSocketHandler(event: string, handler: InboundHandler): void {
  handlers.set(event, handler);
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  io?.to(`user:${userId}`).emit(event, payload);
}

/** Immediately disconnects all of a user's sockets (suspension, sign-out everywhere). */
export function disconnectUser(userId: string): void {
  io?.in(`user:${userId}`).disconnectSockets(true);
}

async function sessionStillValid(socket: Socket): Promise<boolean> {
  const data = socket.data as SocketData;
  if (Date.now() - data.validatedAt < REVALIDATE_MS) return true;
  const session = await prisma.session.findUnique({
    where: { token: data.sessionToken },
    select: { expiresAt: true, user: { select: { status: true } } },
  });
  const valid = !!session && session.expiresAt > new Date() && session.user.status === 'ACTIVE';
  if (valid) data.validatedAt = Date.now();
  return valid;
}

export function attachSockets(server: HttpServer): Server {
  io = new Server(server, {
    path: '/socket.io',
    serveClient: false,
    maxHttpBufferSize: 16 * 1024,
    cors: { origin: env.WEB_ORIGIN, credentials: true },
    // Shorter than the default 25 s so long-polling requests finish well inside proxy timeouts
    // (the hosted web app reaches the API through a same-origin Vercel rewrite).
    pingInterval: 15_000,
    pingTimeout: 20_000,
    allowRequest: (req, callback) => {
      // Cross-origin handshakes carry Origin. Same-origin GET polling (through the web origin's
      // proxy) may omit it, so accept that only when Fetch Metadata says the browser sent it
      // same-origin. A cross-site page cannot produce either.
      const origin = req.headers.origin;
      const fetchSite = req.headers['sec-fetch-site'];
      callback(
        null,
        origin === undefined ? fetchSite === 'same-origin' : origin === env.WEB_ORIGIN,
      );
    },
  });

  io.use(async (socket, next) => {
    try {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(socket.request.headers),
      });
      if (!session) throw new Error('unauthenticated');
      const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { status: true, emailVerified: true },
      });
      if (!user || user.status !== 'ACTIVE' || !user.emailVerified) throw new Error('not allowed');
      const data: SocketData = {
        userId: session.user.id,
        sessionToken: session.session.token,
        validatedAt: Date.now(),
      };
      socket.data = data;
      next();
    } catch {
      void recordSecurityEvent({
        type: SecurityEventType.SOCKET_REJECTED,
        ip: socket.handshake.address,
        metadata: { stage: 'handshake' },
      });
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const { userId } = socket.data as SocketData;
    void socket.join(`user:${userId}`);

    socket.onAny(async (event: string, payload: unknown) => {
      try {
        if (!(await sessionStillValid(socket))) {
          socket.disconnect(true);
          return;
        }
        await consume('socket', `sock:${userId}`, { userId });
        const handler = handlers.get(event);
        if (!handler) {
          void recordSecurityEvent({
            type: SecurityEventType.SOCKET_REJECTED,
            userId,
            metadata: { event: event.slice(0, 60) },
          });
          return;
        }
        await handler(socket, payload);
      } catch (error) {
        logger.debug({ err: error, event, userId }, 'socket event rejected');
        socket.emit('error:event', { event, message: 'Request rejected.' });
      }
    });

    // Periodic revalidation catches revoked sessions even when the client is idle.
    const timer = setInterval(() => {
      sessionStillValid(socket)
        .then((ok) => {
          if (!ok) socket.disconnect(true);
        })
        .catch(() => socket.disconnect(true));
    }, 60_000);
    socket.on('disconnect', () => clearInterval(timer));
  });

  return io;
}
