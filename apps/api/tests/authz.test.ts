/**
 * Octacer checks 3, 4 and 9: anonymous, horizontal (user B vs user A) and vertical (role
 * escalation) access tests made against the real API with manipulated resource ids.
 * Launch gates 1, 3 and 4 depend on this file passing.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { migrator } from './helpers/db.js';
import {
  activeContract,
  conversationBetween,
  proposalOn,
  publishedJob,
} from './helpers/fixtures.js';
import { anonymous, as, createPersona, type Persona } from './helpers/personas.js';

let clientA: Persona,
  clientB: Persona,
  freelancerA: Persona,
  freelancerB: Persona,
  moderator: Persona,
  adminNoMfa: Persona,
  admin: Persona,
  suspendedUser: Persona;
let jobA: { id: string },
  draftA: { id: string },
  proposalA: { id: string },
  contractA: { id: string },
  conversationA: { id: string },
  messageA: { id: string };
let notificationA: { id: string }, experienceA: { id: string }, portfolioA: { id: string };

beforeAll(async () => {
  clientA = await createPersona('Client A', { client: true });
  clientB = await createPersona('Client B', { client: true });
  freelancerA = await createPersona('Freelancer A', { completeFreelancer: true });
  freelancerB = await createPersona('Freelancer B', { completeFreelancer: true });
  moderator = await createPersona('Moderator', {
    staffPermissions: ['reports.read', 'jobs.moderate'],
    twoFactor: true,
  });
  adminNoMfa = await createPersona('Admin without MFA', { superAdmin: true, twoFactor: false });
  admin = await createPersona('Admin', { superAdmin: true, twoFactor: true });
  suspendedUser = await createPersona('Suspended', { client: true, status: 'SUSPENDED' });

  jobA = await publishedJob(clientA);
  draftA = await publishedJob(clientA, { status: 'DRAFT', publishedAt: null });
  proposalA = await proposalOn(jobA.id, freelancerA);
  ({ contract: contractA } = await activeContract(clientA, freelancerA));
  ({ conversation: conversationA, message: messageA } = await conversationBetween(
    clientA,
    freelancerA,
    'private message between A and A',
  ));
  notificationA = await migrator.notification.create({
    data: {
      userId: freelancerA.id,
      type: 'PROPOSAL_SHORTLISTED',
      title: 'Private',
      dedupeKey: 'fixture',
    },
  });
  experienceA = await migrator.experience.create({
    data: {
      userId: freelancerA.id,
      title: 'Engineer',
      company: 'Fixture Co',
      startMonth: '2020-01',
    },
  });
  portfolioA = await migrator.portfolioProject.create({
    data: {
      userId: freelancerA.id,
      title: 'Fixture project',
      description: 'A fixture portfolio project description.',
      techStack: [],
    },
  });
});

describe('anonymous stranger (launch gate 1)', () => {
  const privatePaths = () => [
    '/api/v1/me',
    '/api/v1/me/jobs',
    '/api/v1/me/proposals',
    `/api/v1/proposals/${proposalA.id}`,
    `/api/v1/jobs/${jobA.id}/proposals`,
    '/api/v1/contracts',
    `/api/v1/contracts/${contractA.id}`,
    '/api/v1/conversations',
    `/api/v1/conversations/${conversationA.id}`,
    '/api/v1/notifications',
    '/api/v1/me/portfolio',
    '/api/v1/me/export',
    '/api/v1/admin/overview',
    '/api/v1/admin/users',
  ];

  it('cannot read any private resource', async () => {
    for (const path of privatePaths()) {
      const res = await as(anonymous, 'get', path);
      expect(res.status, path).toBe(401);
      expect(JSON.stringify(res.body)).not.toContain('private message');
    }
  });

  it('cannot see drafts, but can see published public jobs', async () => {
    expect((await as(anonymous, 'get', `/api/v1/jobs/${draftA.id}`)).status).toBe(404);
    expect((await as(anonymous, 'get', `/api/v1/jobs/${jobA.id}`)).status).toBe(200);
  });

  it('cannot write anything', async () => {
    expect((await as(anonymous, 'post', `/api/v1/jobs/${jobA.id}/proposals`, {})).status).toBe(401);
    expect((await as(anonymous, 'post', '/api/v1/jobs', {})).status).toBe(401);
    expect(
      (await as(anonymous, 'post', `/api/v1/conversations/${conversationA.id}/messages`, {}))
        .status,
    ).toBe(401);
  });

  it('public job payloads never include client email or moderation data', async () => {
    const res = await as(anonymous, 'get', `/api/v1/jobs/${jobA.id}`);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain(clientA.email);
    expect(text).not.toContain('moderationNote');
  });
});

describe('user B cannot access or modify user A records (launch gate 3)', () => {
  it('proposals: other freelancer and other client get 404', async () => {
    expect((await as(freelancerB, 'get', `/api/v1/proposals/${proposalA.id}`)).status).toBe(404);
    expect((await as(clientB, 'get', `/api/v1/proposals/${proposalA.id}`)).status).toBe(404);
    expect(
      (await as(freelancerB, 'post', `/api/v1/proposals/${proposalA.id}/status/withdraw`)).status,
    ).toBe(404);
    expect(
      (await as(clientB, 'post', `/api/v1/proposals/${proposalA.id}/status/shortlist`)).status,
    ).toBe(404);
    expect(
      (await as(clientB, 'post', `/api/v1/proposals/${proposalA.id}/status/reject`)).status,
    ).toBe(404);
    const award = await as(clientB, 'post', `/api/v1/proposals/${proposalA.id}/award`, {
      startDate: '2026-12-01',
      expectedEndDate: null,
      scope: 'Trying to award someone else job',
      milestones: [],
    });
    expect(award.status).toBe(404);
    const stored = await migrator.proposal.findUniqueOrThrow({ where: { id: proposalA.id } });
    expect(stored.status).toBe('SUBMITTED');
  });

  it("job owner's proposal list is private to the owner", async () => {
    expect((await as(clientB, 'get', `/api/v1/jobs/${jobA.id}/proposals`)).status).toBe(404);
    const own = await as(clientA, 'get', `/api/v1/jobs/${jobA.id}/proposals`);
    expect(own.status).toBe(200);
    expect(own.body.data.total).toBe(1);
  });

  it('jobs: another client cannot edit, transition or delete', async () => {
    const before = await migrator.job.findUniqueOrThrow({ where: { id: jobA.id } });
    expect((await as(clientB, 'post', `/api/v1/jobs/${jobA.id}/status/close`)).status).toBe(404);
    expect((await as(clientB, 'delete', `/api/v1/jobs/${draftA.id}`)).status).toBe(404);
    expect((await as(clientB, 'get', `/api/v1/jobs/${draftA.id}`)).status).toBe(404);
    const after = await migrator.job.findUniqueOrThrow({ where: { id: jobA.id } });
    expect(after.status).toBe(before.status);
  });

  it('contracts: non-participants cannot read or act', async () => {
    for (const persona of [clientB, freelancerB]) {
      expect((await as(persona, 'get', `/api/v1/contracts/${contractA.id}`)).status).toBe(404);
      expect(
        (
          await as(persona, 'post', `/api/v1/contracts/${contractA.id}/cancel`, {
            reason: 'malicious cancel attempt',
          })
        ).status,
      ).toBe(404);
    }
    expect((await as(clientB, 'post', `/api/v1/contracts/${contractA.id}/complete`)).status).toBe(
      404,
    );
    const list = await as(clientB, 'get', '/api/v1/contracts');
    expect(list.body.data.items).toHaveLength(0);
    expect(
      (await migrator.contract.findUniqueOrThrow({ where: { id: contractA.id } })).status,
    ).toBe('ACTIVE');
  });

  it('conversations and messages are visible to participants only', async () => {
    const res = await as(clientB, 'get', `/api/v1/conversations/${conversationA.id}`);
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toContain('private message');
    const send = await as(clientB, 'post', `/api/v1/conversations/${conversationA.id}/messages`, {
      body: 'injected',
      clientMessageId: crypto.randomUUID(),
      attachmentFileIds: [],
    });
    expect(send.status).toBe(404);
    expect(
      (await as(clientB, 'patch', `/api/v1/messages/${messageA.id}`, { body: 'tampered' })).status,
    ).toBe(404);
    expect(
      (
        await as(freelancerA, 'patch', `/api/v1/messages/${messageA.id}`, {
          body: 'tampered by recipient',
        })
      ).status,
    ).toBe(404);
    expect((await migrator.message.findUniqueOrThrow({ where: { id: messageA.id } })).body).toBe(
      'private message between A and A',
    );
    const own = await as(freelancerA, 'get', `/api/v1/conversations/${conversationA.id}`);
    expect(own.status).toBe(200);
  });

  it('notifications belong to their recipient', async () => {
    expect(
      (await as(freelancerB, 'post', `/api/v1/notifications/${notificationA.id}/read`)).status,
    ).toBe(404);
    const list = await as(freelancerB, 'get', '/api/v1/notifications');
    expect(
      list.body.data.items.find((n: { id: string }) => n.id === notificationA.id),
    ).toBeUndefined();
  });

  it('profile sections and portfolio cannot be changed by another freelancer', async () => {
    expect(
      (
        await as(
          freelancerB,
          'delete',
          `/api/v1/me/freelancer-profile/experiences/${experienceA.id}`,
        )
      ).status,
    ).toBe(404);
    const edit = await as(freelancerB, 'put', `/api/v1/me/portfolio/${portfolioA.id}`, {
      title: 'Hijacked',
      description: 'This should never be saved on someone else project.',
      techStack: [],
      liveUrl: null,
      repoUrl: null,
      fileIds: [],
    });
    expect(edit.status).toBe(404);
    expect((await as(freelancerB, 'delete', `/api/v1/me/portfolio/${portfolioA.id}`)).status).toBe(
      404,
    );
    expect(
      (await migrator.portfolioProject.findUniqueOrThrow({ where: { id: portfolioA.id } })).title,
    ).toBe('Fixture project');
  });

  it('reordering portfolio cannot include another user projects', async () => {
    const res = await as(freelancerB, 'put', '/api/v1/me/portfolio/order', {
      projectIds: [portfolioA.id],
    });
    expect(res.status).toBe(400);
  });
});

describe('vertical privilege escalation (launch gate 4)', () => {
  it('public sign-up cannot set role, status or verification fields', async () => {
    const res = await as(anonymous, 'post', '/api/auth/sign-up/email', {
      name: 'Escalation attempt',
      email: `escalate.${Date.now()}@devlance.test`,
      password: 'a-long-enough-password-1',
      status: 'ACTIVE',
      primaryRole: 'CLIENT',
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
    const res2 = await as(anonymous, 'post', '/api/auth/sign-up/email', {
      name: 'Escalation attempt 2',
      email: `escalate2.${Date.now()}@devlance.test`,
      password: 'a-long-enough-password-1',
      emailVerified: true,
      twoFactorEnabled: true,
    });
    if (res2.status === 200) {
      const created = await migrator.user.findFirstOrThrow({
        where: { name: 'Escalation attempt 2' },
      });
      expect(created.emailVerified).toBe(false);
      expect(created.twoFactorEnabled).toBe(false);
      expect(await migrator.userStaffRole.count({ where: { userId: created.id } })).toBe(0);
    }
  });

  it('no user can grant themselves staff permissions through account endpoints (mass assignment)', async () => {
    const res = await as(freelancerA, 'patch', '/api/v1/me', {
      name: 'Still me',
      role: 'admin',
      permissions: ['admins.manage'],
      status: 'ACTIVE',
    });
    expect(res.status).toBe(400);
    expect(await migrator.userStaffRole.count({ where: { userId: freelancerA.id } })).toBe(0);
  });

  it('non-staff users get 404 from every admin route', async () => {
    for (const persona of [clientA, freelancerA]) {
      expect((await as(persona, 'get', '/api/v1/admin/overview')).status).toBe(404);
      expect((await as(persona, 'get', '/api/v1/admin/users')).status).toBe(404);
      expect(
        (
          await as(persona, 'post', `/api/v1/admin/users/${clientB.id}/suspend`, {
            reason: 'trying to suspend someone',
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await as(persona, 'post', '/api/v1/admin/staff-assignments', {
            userId: persona.id,
            roleId: persona.id,
            reason: 'make me admin please',
          })
        ).status,
      ).toBe(404);
    }
  });

  it('staff without a permission are denied that route', async () => {
    expect((await as(moderator, 'get', '/api/v1/admin/reports')).status).toBe(200);
    expect((await as(moderator, 'get', '/api/v1/admin/users')).status).toBe(403);
    expect(
      (
        await as(moderator, 'post', `/api/v1/admin/users/${clientB.id}/suspend`, {
          reason: 'moderator overreach attempt',
        })
      ).status,
    ).toBe(403);
    expect((await as(moderator, 'get', '/api/v1/admin/staff-roles')).status).toBe(403);
  });

  it('administrators without MFA are locked out of admin routes', async () => {
    const res = await as(adminNoMfa, 'get', '/api/v1/admin/overview');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('MFA_REQUIRED');
  });

  it('admins with MFA can use admin routes; staff management cannot grant admins.manage to custom roles', async () => {
    expect((await as(admin, 'get', '/api/v1/admin/overview')).status).toBe(200);
    const res = await as(admin, 'post', '/api/v1/admin/staff-roles', {
      name: 'Shadow admin',
      description: '',
      permissions: ['admins.manage'],
    });
    expect(res.status).toBe(400);
  });

  it('admin access never includes private messages', async () => {
    expect((await as(admin, 'get', `/api/v1/conversations/${conversationA.id}`)).status).toBe(404);
    expect((await as(admin, 'get', `/api/v1/contracts/${contractA.id}`)).status).toBe(404);
    expect((await as(admin, 'get', `/api/v1/proposals/${proposalA.id}`)).status).toBe(404);
  });

  it('capabilities are enforced: freelancers cannot post jobs, clients cannot bid', async () => {
    const postJob = await as(freelancerA, 'post', '/api/v1/jobs', {});
    expect(postJob.status).toBe(403);
    expect(postJob.body.error.code).toBe('CAPABILITY_REQUIRED');
    const bid = await as(clientB, 'post', `/api/v1/jobs/${jobA.id}/proposals`, {});
    expect(bid.status).toBe(403);
  });
});

describe('suspended accounts', () => {
  it('cannot use an existing session', async () => {
    const res = await as(suspendedUser, 'get', '/api/v1/me/jobs');
    expect([401, 403]).toContain(res.status);
  });

  it('suspension by an admin revokes sessions immediately and is audited', async () => {
    const victim = await createPersona('To be suspended', { client: true });
    expect((await as(victim, 'get', '/api/v1/me')).status).toBe(200);
    const res = await as(admin, 'post', `/api/v1/admin/users/${victim.id}/suspend`, {
      reason: 'Repeated spam reported by several users',
    });
    expect(res.status).toBe(200);
    expect((await as(victim, 'get', '/api/v1/me')).status).toBe(401);
    expect(await migrator.session.count({ where: { userId: victim.id } })).toBe(0);
    const audit = await migrator.auditLog.findFirst({
      where: { action: 'user.suspend', targetId: victim.id },
    });
    expect(audit?.reason).toContain('spam');
  });

  it('cannot sign in again', async () => {
    const victim = await createPersona('Suspended sign-in', { client: true });
    await migrator.user.update({ where: { id: victim.id }, data: { status: 'SUSPENDED' } });
    const { auth } = await import('../src/auth/auth.js');
    const before = await migrator.session.count({ where: { userId: victim.id } });
    const response = await auth.api.signInEmail({
      body: { email: victim.email, password: 'test-password-for-ci-only-1' },
      asResponse: true,
    });
    expect(response.ok).toBe(false);
    expect(await migrator.session.count({ where: { userId: victim.id } })).toBe(before);
  });
});
