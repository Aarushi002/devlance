/**
 * Security controls: CSRF/origin checks, strict validation (check 10), injection and unsafe
 * content (check 11), safe errors (check 12), headers, route access coverage (check 4), RLS
 * isolation and context leakage (check 2), uploads/malware (checks 10 + upload controls),
 * authentication behaviour (check 8) and WebSocket authorization.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { io as ioClient } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { routeRegistry } from '../src/http/route.js';
import { attachSockets } from '../src/sockets/index.js';
import { migrator } from './helpers/db.js';
import {
  conversationBetween,
  jobPayload,
  proposalPayload,
  publishedJob,
} from './helpers/fixtures.js';
import { anonymous, app, as, createPersona, WEB_ORIGIN, type Persona } from './helpers/personas.js';

let client: Persona, freelancer: Persona, other: Persona;

beforeAll(async () => {
  client = await createPersona('Security client', { client: true });
  freelancer = await createPersona('Security freelancer', { completeFreelancer: true });
  other = await createPersona('Security other', { completeFreelancer: true, client: true });
});

describe('CSRF and request format', () => {
  it('rejects state-changing requests from a foreign origin', async () => {
    const res = await request(app)
      .post('/api/v1/jobs')
      .set('Origin', 'https://evil.example')
      .set('Cookie', client.cookie)
      .set('Content-Type', 'application/json')
      .send(JSON.stringify(await jobPayload()));
    expect(res.status).toBe(403);
    // The middleware records the event without awaiting it (the response must not wait on logging),
    // so poll until the row is visible instead of reading once.
    await expect
      .poll(() => migrator.securityEvent.count({ where: { type: 'CSRF_REJECTED' } }), {
        timeout: 5_000,
      })
      .toBeGreaterThan(0);
  });

  it('rejects cross-site requests identified only by fetch metadata', async () => {
    const res = await request(app)
      .post('/api/v1/notifications/read-all')
      .set('Sec-Fetch-Site', 'cross-site')
      .set('Cookie', client.cookie);
    expect(res.status).toBe(403);
  });

  it('rejects non-JSON bodies (a cross-site form cannot send JSON)', async () => {
    const res = await request(app)
      .patch('/api/v1/me')
      .set('Origin', WEB_ORIGIN)
      .set('Cookie', client.cookie)
      .set('Content-Type', 'text/plain')
      .send('{"name":"form post"}');
    expect(res.status).toBe(415);
  });

  it('credentialed CORS is limited to the web origin', async () => {
    const evil = await request(app)
      .options('/api/v1/me')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'GET');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    const good = await request(app)
      .options('/api/v1/me')
      .set('Origin', WEB_ORIGIN)
      .set('Access-Control-Request-Method', 'GET');
    expect(good.headers['access-control-allow-origin']).toBe(WEB_ORIGIN);
    expect(good.headers['access-control-allow-credentials']).toBe('true');
  });
});

describe('validation (check 10)', () => {
  it('rejects unknown fields, wrong types and out-of-range values', async () => {
    const extra = await as(client, 'post', '/api/v1/jobs', {
      ...(await jobPayload()),
      clientId: other.id,
    });
    expect(extra.status).toBe(400);
    const wrong = await as(client, 'post', '/api/v1/jobs', {
      ...(await jobPayload()),
      budgetMaxMinor: -5,
    });
    expect(wrong.status).toBe(400);
    const huge = await as(client, 'post', '/api/v1/jobs', {
      ...(await jobPayload()),
      title: 'x'.repeat(5000),
    });
    expect(huge.status).toBe(400);
    expect(huge.body.error.details.length).toBeGreaterThan(0);
  });

  it('rejects malformed ids and query parameters', async () => {
    expect((await as(client, 'get', '/api/v1/jobs/not-a-uuid')).status).toBe(400);
    expect((await as(client, 'get', '/api/v1/jobs?pageSize=100000')).status).toBe(400);
    expect((await as(client, 'get', '/api/v1/jobs?sort=DROP')).status).toBe(400);
  });

  it('accepts only http(s) URLs without credentials for profile links', async () => {
    const base = {
      headline: 'Engineer building web applications',
      bio: '',
      primaryCategoryId: null,
      hourlyRateMinor: null,
      currency: 'INR',
      country: 'IN',
      city: null,
      availability: null,
      languages: [],
      linkedinUrl: null,
      websiteUrl: null,
      visibility: 'PUBLIC',
    };
    for (const githubUrl of [
      'javascript:alert(1)',
      'data:text/html,hi',
      'https://user:pass@github.com/x',
      'ftp://example.com',
    ]) {
      expect(
        (await as(freelancer, 'put', '/api/v1/me/freelancer-profile', { ...base, githubUrl }))
          .status,
        githubUrl,
      ).toBe(400);
    }
    expect(
      (
        await as(freelancer, 'put', '/api/v1/me/freelancer-profile', {
          ...base,
          githubUrl: 'https://github.com/example',
        })
      ).status,
    ).toBe(204);
  });

  it('rejects oversized JSON bodies', async () => {
    const res = await as(client, 'patch', '/api/v1/me', { name: 'a'.repeat(200_000) });
    expect(res.status).toBe(413);
  });
});

describe('injection and unsafe content (check 11)', () => {
  it('treats SQL injection payloads in search as plain text', async () => {
    for (const q of ["'; DROP TABLE jobs; --", "' OR 1=1 --", '\\x00', 'a & b | !c']) {
      const res = await as(anonymous, 'get', `/api/v1/jobs?q=${encodeURIComponent(q)}`);
      expect(res.status, q).toBe(200);
    }
    expect(await migrator.job.count()).toBeGreaterThanOrEqual(0);
  });

  it('stores script-like content verbatim as text (rendered escaped by the client)', async () => {
    const payload = '<img src=x onerror=alert(1)><script>alert("x")</script>';
    const xssClient = await createPersona('XSS client', { client: true });
    const xssFreelancer = await createPersona('XSS freelancer', { completeFreelancer: true });
    const job = await publishedJob(xssClient);
    expect(
      (await as(xssFreelancer, 'post', `/api/v1/jobs/${job.id}/proposals`, proposalPayload()))
        .status,
    ).toBe(201);
    const conv = await as(xssClient, 'post', '/api/v1/conversations', {
      userId: xssFreelancer.id,
      jobId: job.id,
    });
    const sent = await as(
      xssClient,
      'post',
      `/api/v1/conversations/${conv.body.data.id}/messages`,
      { body: payload, clientMessageId: crypto.randomUUID(), attachmentFileIds: [] },
    );
    expect(sent.status).toBe(201);
    expect(sent.body.data.body).toBe(payload);
    expect(sent.headers['content-type']).toContain('application/json');
  });

  it('strips control characters from text input', async () => {
    const res = await as(client, 'patch', '/api/v1/me', { name: 'Name\u0000With\u0007Controls' });
    expect(res.status).toBe(204);
    expect((await migrator.user.findUniqueOrThrow({ where: { id: client.id } })).name).toBe(
      'NameWithControls',
    );
  });
});

describe('safe errors (check 12)', () => {
  it('never exposes stack traces, SQL or paths', async () => {
    const malformed = await request(app)
      .post('/api/v1/jobs')
      .set('Origin', WEB_ORIGIN)
      .set('Cookie', client.cookie)
      .set('Content-Type', 'application/json')
      .send('{"broken": ');
    expect(malformed.status).toBe(400);
    for (const res of [
      malformed,
      await as(client, 'get', '/api/v1/does-not-exist'),
      await as(client, 'get', '/api/v1/jobs/not-a-uuid'),
    ]) {
      const text = JSON.stringify(res.body);
      expect(text).not.toMatch(/at \w+ \(|node_modules|prisma|SELECT |\\src\\|\/src\//i);
      expect(res.body.error.requestId).toBeTruthy();
      expect(res.headers['x-request-id']).toBe(res.body.error.requestId);
    }
  });
});

describe('security headers', () => {
  it('sets strict headers on API responses', async () => {
    const res = await as(anonymous, 'get', '/api/v1/health');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['permissions-policy']).toContain('camera=()');
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('route access coverage (check 4: deny by default)', () => {
  /** The complete list of routes reachable without a session. Adding one requires updating this list. */
  const PUBLIC_ROUTES = new Set([
    'get /health/',
    'get /health/ready',
    'get /taxonomy/categories',
    'get /taxonomy/skills',
    'get /freelancers/',
    'get /freelancers/:id',
    'get /clients/:id',
    'get /jobs/',
    'get /jobs/:id',
    'get /files/:id/download',
    'post /contact/',
    'get /sitemap.xml/',
  ]);

  it('every registered route declares access, and only the reviewed list is public', () => {
    expect(routeRegistry.length).toBeGreaterThan(80);
    const publicRoutes = routeRegistry
      .filter((r) => r.access.kind === 'public')
      .map((r) => `${r.method} ${r.mount}${r.path}`.replace(/\/\/$/, '/'));
    for (const route of publicRoutes) expect(PUBLIC_ROUTES.has(route), route).toBe(true);
    const adminRoutes = routeRegistry.filter((r) => r.mount === '/admin');
    expect(adminRoutes.length).toBeGreaterThan(20);
    for (const r of adminRoutes) expect(r.access.kind, `${r.method} ${r.path}`).toBe('staff');
  });
});

describe('row-level security (check 2)', () => {
  const appDb = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env['DATABASE_URL'] ?? '', max: 1 }),
  });
  afterAll(() => appDb.$disconnect());

  it('the runtime role sees no private rows without a user context (fail closed)', async () => {
    await conversationBetween(client, freelancer, 'rls probe message');
    expect(await appDb.message.count()).toBe(0);
    expect(await appDb.contract.count()).toBe(0);
    expect(await appDb.proposal.count()).toBe(0);
    expect(await migrator.message.count()).toBeGreaterThan(0);
  });

  it('a user context only reveals that user rows, and does not leak to the next query on the same pooled connection', async () => {
    const own = await appDb.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.user_id', ${client.id}, true)`;
      return tx.message.count();
    });
    expect(own).toBeGreaterThan(0);
    const otherCtx = await appDb.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.user_id', ${other.id}, true)`;
      return tx.message.count();
    });
    expect(otherCtx).toBe(0);
    // Same single-connection pool, after the transaction: context must be gone.
    expect(await appDb.message.count()).toBe(0);
  });

  it('the runtime role is not the table owner and cannot bypass RLS or rewrite audit logs', async () => {
    const [role] = await appDb.$queryRaw<
      { rolbypassrls: boolean; rolsuper: boolean }[]
    >`SELECT rolbypassrls, rolsuper FROM pg_roles WHERE rolname = current_user`;
    expect(role).toEqual({ rolbypassrls: false, rolsuper: false });
    await expect(appDb.$executeRaw`UPDATE audit_logs SET reason = 'tampered'`).rejects.toThrow();
    await expect(appDb.$executeRaw`DELETE FROM security_events`).rejects.toThrow();
    await expect(appDb.$executeRaw`CREATE TABLE should_fail (id int)`).rejects.toThrow();
  });
});

describe('uploads (file security)', () => {
  const upload = async (
    persona: Persona,
    name: string,
    bytes: Buffer,
    purpose = 'MESSAGE_ATTACHMENT',
  ) => {
    const created = await as(persona, 'post', '/api/v1/uploads', {
      purpose,
      fileName: name,
      sizeBytes: bytes.length,
      contentType: 'application/octet-stream',
    });
    if (created.status !== 201)
      return { status: created.status, code: created.body.error?.code as string };
    const put = await fetch(created.body.data.uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(bytes.length),
      },
      body: bytes,
    });
    expect(put.ok).toBe(true);
    await as(persona, 'post', `/api/v1/uploads/${created.body.data.fileId}/complete`);
    const { scanUploadedFile } = await import('../src/modules/files/files.service.js');
    await scanUploadedFile(created.body.data.fileId as string); // run the worker step inline
    const file = await migrator.file.findUniqueOrThrow({ where: { id: created.body.data.fileId } });
    return { status: 201, fileId: file.id, fileStatus: file.status, reason: file.rejectReason };
  };

  it('accepts clean files and rejects malware, disguised types and executables', async () => {
    const clean = await upload(
      freelancer,
      'notes.txt',
      Buffer.from('Project notes for the client.'),
    );
    expect(clean.fileStatus).toBe('CLEAN');
    const eicar = await upload(
      freelancer,
      'eicar.txt',
      Buffer.from('X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'),
    );
    expect(eicar.fileStatus).toBe('REJECTED');
    expect(eicar.reason).toMatch(/malware/i);
    const svg = await upload(
      freelancer,
      'logo.png',
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
    );
    expect(svg.fileStatus).toBe('REJECTED');
    const exe = await upload(freelancer, 'setup.exe', Buffer.from('MZ fake'));
    expect(exe.status).toBe(400);
    const traversal = await as(freelancer, 'post', '/api/v1/uploads', {
      purpose: 'MESSAGE_ATTACHMENT',
      fileName: '../../etc/passwd.txt',
      sizeBytes: 10,
      contentType: 'text/plain',
    });
    expect(traversal.status).toBe(201);
    const stored = await migrator.file.findUniqueOrThrow({
      where: { id: traversal.body.data.fileId },
    });
    expect(stored.originalName).toBe('passwd.txt');
    expect(stored.storageKey).toMatch(/^quarantine\/[0-9a-f-]{36}$/);
  });

  it('rejected or unattached files cannot be downloaded by others, and files cannot be attached by non-owners', async () => {
    const clean = await upload(
      freelancer,
      'private.txt',
      Buffer.from('Private deliverable draft.'),
    );
    expect((await as(other, 'get', `/api/v1/files/${clean.fileId}/download`)).status).toBe(404);
    expect((await as(anonymous, 'get', `/api/v1/files/${clean.fileId}/download`)).status).toBe(404);
    expect((await as(freelancer, 'get', `/api/v1/files/${clean.fileId}/download`)).status).toBe(
      302,
    );
    const job = await publishedJob(client);
    const steal = await as(
      other,
      'post',
      `/api/v1/jobs/${job.id}/proposals`,
      proposalPayload({ attachmentFileIds: [clean.fileId] }),
    );
    expect(steal.status).toBe(400);
  });

  it('blocks disallowed types for a purpose before upload', async () => {
    const res = await as(client, 'post', '/api/v1/uploads', {
      purpose: 'AVATAR',
      fileName: 'avatar.svg',
      sizeBytes: 100,
      contentType: 'image/svg+xml',
    });
    expect(res.status).toBe(400);
    const big = await as(client, 'post', '/api/v1/uploads', {
      purpose: 'AVATAR',
      fileName: 'avatar.png',
      sizeBytes: 50 * 1024 * 1024,
      contentType: 'image/png',
    });
    expect(big.status).toBe(400);
  });
});

describe('authentication behaviour (check 8)', () => {
  it('sign-up responses do not reveal whether an email exists', async () => {
    const email = `enum.${Date.now()}@devlance.test`;
    const first = await as(anonymous, 'post', '/api/auth/sign-up/email', {
      name: 'Enum One',
      email,
      password: 'a-long-enough-password-1',
    });
    const second = await as(anonymous, 'post', '/api/auth/sign-up/email', {
      name: 'Enum Two',
      email,
      password: 'a-long-enough-password-2',
    });
    expect(first.status).toBe(200);
    expect(second.status).toBe(first.status);
    expect(Object.keys(second.body).sort()).toEqual(Object.keys(first.body).sort());
    expect(first.body.token).toBeNull();
  });

  it('password reset requests answer identically for unknown emails', async () => {
    const known = await as(anonymous, 'post', '/api/auth/request-password-reset', {
      email: client.email,
      redirectTo: '/reset-password',
    });
    const unknown = await as(anonymous, 'post', '/api/auth/request-password-reset', {
      email: 'nobody@devlance.test',
      redirectTo: '/reset-password',
    });
    expect(known.status).toBe(unknown.status);
    expect(known.body).toEqual(unknown.body);
  });

  it('password reset tokens are single use and revoke existing sessions', async () => {
    const user = await createPersona('Reset user', { client: true });
    const { auth } = await import('../src/auth/auth.js');
    await auth.api.requestPasswordReset({
      body: { email: user.email, redirectTo: '/reset-password' },
    });
    const verification = await migrator.verification.findFirstOrThrow({
      where: { value: user.id },
      orderBy: { createdAt: 'desc' },
    });
    const token = verification.identifier.replace(/^reset-password:/, '');
    const first = await as(anonymous, 'post', '/api/auth/reset-password', {
      token,
      newPassword: 'a-brand-new-password-123',
    });
    expect(first.status).toBe(200);
    const reuse = await as(anonymous, 'post', '/api/auth/reset-password', {
      token,
      newPassword: 'another-new-password-456',
    });
    expect(reuse.status).toBeGreaterThanOrEqual(400);
    expect((await as(user, 'get', '/api/v1/me')).status).toBe(401);
  });

  it('a user with two-factor enabled gets no session from a password alone', async () => {
    const user = await createPersona('TOTP user', { client: true, signIn: false });
    await migrator.user.update({ where: { id: user.id }, data: { twoFactorEnabled: true } });
    const { auth } = await import('../src/auth/auth.js');
    const before = await migrator.session.count({ where: { userId: user.id } });
    const res = await auth.api.signInEmail({
      body: { email: user.email, password: 'test-password-for-ci-only-1' },
      asResponse: true,
    });
    const body = (await res.json()) as { twoFactorRedirect?: boolean };
    expect(body.twoFactorRedirect).toBe(true);
    expect(await migrator.session.count({ where: { userId: user.id } })).toBe(before);
  });

  it('unverified accounts cannot use marketplace endpoints', async () => {
    const unverified = await createPersona('Unverified', { client: true, verified: false });
    expect(unverified.cookie).toBe('');
  });
});

describe('websocket authorization', () => {
  let server: Server;
  let url: string;
  beforeAll(async () => {
    server = createServer(app);
    attachSockets(server);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const connect = (persona: Persona, origin = WEB_ORIGIN) =>
    new Promise<{ ok: boolean; socket: ReturnType<typeof ioClient> }>((resolve) => {
      const socket = ioClient(url, {
        transports: ['websocket'],
        extraHeaders: { Cookie: persona.cookie, Origin: origin },
        reconnection: false,
        timeout: 4000,
      });
      socket.on('connect', () => resolve({ ok: true, socket }));
      socket.on('connect_error', () => resolve({ ok: false, socket }));
    });

  it('rejects anonymous and foreign-origin connections', async () => {
    const anon = await connect(anonymous);
    expect(anon.ok).toBe(false);
    anon.socket.close();
    const foreign = await connect(client, 'https://evil.example');
    expect(foreign.ok).toBe(false);
    foreign.socket.close();
  });

  it('does not relay typing events into conversations the user is not part of', async () => {
    const a = await createPersona('Socket A', { client: true });
    const b = await createPersona('Socket B', { completeFreelancer: true });
    const { conversation } = await conversationBetween(a, b, 'socket fixture');
    const intruder = await connect(other);
    const victim = await connect(b);
    expect(intruder.ok && victim.ok).toBe(true);
    let leaked = false;
    victim.socket.on('conversation:typing', () => (leaked = true));
    const rejected = new Promise<boolean>((resolve) =>
      intruder.socket.on('error:event', () => resolve(true)),
    );
    intruder.socket.emit('conversation:typing', { conversationId: conversation.id });
    intruder.socket.emit('room:join', { room: `user:${b.id}` });
    expect(await rejected).toBe(true);
    await new Promise((r) => setTimeout(r, 300));
    expect(leaked).toBe(false);
    intruder.socket.close();
    victim.socket.close();
  });
});
