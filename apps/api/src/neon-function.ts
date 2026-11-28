/**
 * Neon Functions entry point (free hosting, owner decision 2026-11-28).
 *
 * Neon Functions call a web-standard `fetch(request)` handler, while DevLance's API is an Express +
 * Socket.IO server. Each function isolate is a full Node.js process, so this adapter starts the
 * unchanged API on a private loopback port and forwards every request to it. The job worker runs
 * as a child process so it keeps its own, separate database role (devlance_worker).
 *
 * Database URLs: Neon injects DATABASE_URL for its owner role, which can bypass row-level
 * security. DevLance must never use it, so the restricted URLs are supplied as DEVLANCE_* secrets
 * and mapped over the injected ones before any application module reads the environment.
 */
import { fork, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}
process.env['DATABASE_URL'] = requireEnv('DEVLANCE_DATABASE_URL');
process.env['WORKER_DATABASE_URL'] = requireEnv('DEVLANCE_WORKER_DATABASE_URL');
for (const injected of ['DATABASE_URL_UNPOOLED', 'MIGRATION_DATABASE_URL', 'PGPASSWORD']) {
  delete process.env[injected];
}

const { startHttpServer } = await import('./http-server.js');
const { logger } = await import('./lib/logger.js');

const running = await startHttpServer(0, '127.0.0.1');
const upstream = `http://127.0.0.1:${running.port}`;

// --- worker child process -------------------------------------------------------------------
let worker: ChildProcess | null = null;
let stopping = false;
function startWorker() {
  if (stopping || worker) return;
  const child = fork(fileURLToPath(new URL('./worker.mjs', import.meta.url)), {
    env: process.env,
    stdio: 'inherit',
  });
  worker = child;
  child.on('exit', (code) => {
    worker = null;
    if (!stopping) {
      logger.warn({ code }, 'worker exited; restarting in 5 s');
      setTimeout(startWorker, 5_000).unref();
    }
  });
}
startWorker();

process.on('SIGINT', () => {
  // Neon sends SIGINT about 5 s before evicting the isolate.
  stopping = true;
  worker?.kill('SIGTERM');
  void running.close();
});

// --- scheduled wake-up ----------------------------------------------------------------------
const TRIGGER_PATH = '/__neon/trigger';
const TRIGGER_HOLD_MS = 50_000;

/**
 * A Neon schedule trigger keeps the isolate (and so the job worker) alive for a short window so
 * queued emails and maintenance jobs run even when nobody is using the site. Neon strips
 * client-supplied x-neon-* headers, so a matching invocation id proves the call came from Neon.
 */
async function handleTrigger(request: Request): Promise<Response> {
  const headerId = request.headers.get('x-neon-trigger-invocation-id');
  const body = (await request.json().catch(() => null)) as { invocation_id?: unknown } | null;
  if (!headerId || body?.invocation_id !== headerId) {
    return new Response('not found', { status: 404 });
  }
  startWorker();
  await new Promise((resolve) => setTimeout(resolve, TRIGGER_HOLD_MS));
  return new Response(null, { status: 204 });
}

// --- request forwarding ---------------------------------------------------------------------
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'upgrade',
  'content-length',
  'content-encoding',
  'host',
]);

async function forward(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const headers = new Headers();
  for (const [name, value] of request.headers) {
    if (!HOP_BY_HOP.has(name)) headers.set(name, value);
  }
  // fetch() would transparently decompress, so ask the API for an uncompressed body.
  headers.delete('accept-encoding');

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  const res = await fetch(`${upstream}${url.pathname}${url.search}`, {
    method: request.method,
    headers,
    body: hasBody ? request.body : undefined,
    redirect: 'manual',
    // Required by undici when streaming a request body.
    ...(hasBody ? { duplex: 'half' } : {}),
  } as RequestInit);

  const out = new Headers();
  for (const [name, value] of res.headers) {
    if (!HOP_BY_HOP.has(name) && name !== 'set-cookie') out.set(name, value);
  }
  for (const cookie of res.headers.getSetCookie()) out.append('set-cookie', cookie);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('upgrade')) {
      // The browser reaches the API through Vercel rewrites, which carry long-polling only.
      return new Response('WebSocket upgrades are not supported here', { status: 426 });
    }
    const { pathname } = new URL(request.url);
    if (pathname === TRIGGER_PATH && request.method === 'POST') return handleTrigger(request);
    return forward(request);
  },
};
