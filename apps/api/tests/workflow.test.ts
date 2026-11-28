/**
 * Marketplace workflows through the real API: job lifecycle, proposals, the atomic award,
 * contract state machine, deliverables, completion and double-blind reviews. Includes the
 * concurrency test for simultaneous awards (one live contract per job).
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { migrator } from './helpers/db.js';
import { jobPayload, proposalPayload, publishedJob } from './helpers/fixtures.js';
import { as, createPersona, type Persona } from './helpers/personas.js';

/** A unique, valid (>= 100 characters) cover letter. */
const letter = (tag: string) =>
  `Cover letter for ${tag}: I have delivered similar projects, I would start with discovery and a written plan, then weekly demos.`;

let client: Persona, freelancer: Persona, freelancer2: Persona, incomplete: Persona;

beforeAll(async () => {
  client = await createPersona('Workflow client', { client: true });
  freelancer = await createPersona('Workflow freelancer', { completeFreelancer: true });
  freelancer2 = await createPersona('Second freelancer', { completeFreelancer: true });
  incomplete = await createPersona('Incomplete freelancer', { freelancer: true });
});

describe('end-to-end hiring workflow', () => {
  it('runs job → proposal → shortlist → award → accept → deliver → revise → complete → reviews', async () => {
    // Client creates a draft and publishes it.
    const created = await as(client, 'post', '/api/v1/jobs', await jobPayload());
    expect(created.status).toBe(201);
    const jobId = created.body.data.id as string;
    expect(created.body.data.status).toBe('DRAFT');
    expect(
      (await as(freelancer, 'post', `/api/v1/jobs/${jobId}/proposals`, proposalPayload())).status,
    ).toBe(409);
    expect(
      (await as(client, 'post', `/api/v1/jobs/${jobId}/status/publish`)).body.data.status,
    ).toBe('PUBLISHED');

    // Freelancer finds it in search and applies.
    const search = await as(freelancer, 'get', '/api/v1/jobs?q=dashboard%20operations');
    expect(search.body.data.items.some((j: { id: string }) => j.id === jobId)).toBe(true);
    const proposal = await as(
      freelancer,
      'post',
      `/api/v1/jobs/${jobId}/proposals`,
      proposalPayload(),
    );
    expect(proposal.status).toBe(201);
    const proposalId = proposal.body.data.id as string;
    const second = await as(
      freelancer2,
      'post',
      `/api/v1/jobs/${jobId}/proposals`,
      proposalPayload({ amountMinor: '7000000' }),
    );
    expect(second.status).toBe(201);

    // Client opens it (→ UNDER_REVIEW), shortlists, messages, and awards.
    const viewed = await as(client, 'get', `/api/v1/proposals/${proposalId}`);
    expect(viewed.body.data.status).toBe('UNDER_REVIEW');
    expect(
      (await as(client, 'post', `/api/v1/proposals/${proposalId}/status/shortlist`)).body.data
        .status,
    ).toBe('SHORTLISTED');
    const conv = await as(client, 'post', '/api/v1/conversations', {
      userId: freelancer.id,
      jobId,
    });
    expect(conv.status).toBe(200);
    const msg = await as(client, 'post', `/api/v1/conversations/${conv.body.data.id}/messages`, {
      body: 'Can you start next week?',
      clientMessageId: crypto.randomUUID(),
      attachmentFileIds: [],
    });
    expect(msg.status).toBe(201);

    const award = await as(client, 'post', `/api/v1/proposals/${proposalId}/award`, {
      startDate: '2026-12-01',
      expectedEndDate: '2026-12-31',
      scope: 'Deliver the dashboard described in the job post in two milestones.',
      milestones: [
        { title: 'Exception list', description: '', amountMinor: '3000000', dueDate: null },
        { title: 'Assignment workflow', description: '', amountMinor: '3500000', dueDate: null },
      ],
    });
    expect(award.status).toBe(201);
    const contractId = award.body.data.id as string;
    // The agreed amount is copied from the proposal on the server.
    const stored = await migrator.contract.findUniqueOrThrow({ where: { id: contractId } });
    expect(stored.amountMinor).toBe(6_500_000n);
    expect((await migrator.job.findUniqueOrThrow({ where: { id: jobId } })).status).toBe('AWARDED');

    // Freelancer accepts: job in progress, the other proposal is rejected.
    expect(
      (await as(freelancer, 'post', `/api/v1/contracts/${contractId}/accept`)).body.data.status,
    ).toBe('ACTIVE');
    expect((await migrator.job.findUniqueOrThrow({ where: { id: jobId } })).status).toBe(
      'IN_PROGRESS',
    );
    expect(
      (await migrator.proposal.findUniqueOrThrow({ where: { id: second.body.data.id } })).status,
    ).toBe('REJECTED');
    expect(
      await migrator.notification.count({
        where: { userId: freelancer2.id, type: 'PROPOSAL_REJECTED' },
      }),
    ).toBe(1);

    // Client cannot complete a review step that does not exist; freelancer submits work.
    const contract = await as(freelancer, 'get', `/api/v1/contracts/${contractId}`);
    const milestoneId = contract.body.data.milestones[0].id as string;
    expect(
      (
        await as(client, 'post', `/api/v1/contracts/${contractId}/deliverables`, {
          milestoneId,
          note: 'client cannot submit work',
          fileIds: [],
        })
      ).status,
    ).toBe(403);
    const deliver = await as(freelancer, 'post', `/api/v1/contracts/${contractId}/deliverables`, {
      milestoneId,
      note: 'First milestone is ready for review on staging.',
      fileIds: [],
    });
    expect(deliver.status).toBe(201);
    const deliverableId = deliver.body.data.id as string;

    const revise = await as(
      client,
      'post',
      `/api/v1/contracts/${contractId}/deliverables/${deliverableId}/request-revision`,
      { note: 'Please add filters by date.' },
    );
    expect(revise.body.data.status).toBe('REVISION_REQUESTED');
    const deliver2 = await as(freelancer, 'post', `/api/v1/contracts/${contractId}/deliverables`, {
      milestoneId,
      note: 'Date filters added as requested.',
      fileIds: [],
    });
    const approve = await as(
      client,
      'post',
      `/api/v1/contracts/${contractId}/deliverables/${deliver2.body.data.id}/approve`,
      { note: '' },
    );
    expect(approve.body.data.status).toBe('ACTIVE');

    // Reviews are not allowed before completion.
    expect(
      (
        await as(client, 'post', `/api/v1/contracts/${contractId}/reviews`, {
          rating: 5,
          body: 'Great work on this project overall.',
        })
      ).status,
    ).toBe(409);
    expect((await as(freelancer, 'post', `/api/v1/contracts/${contractId}/complete`)).status).toBe(
      403,
    );
    expect(
      (await as(client, 'post', `/api/v1/contracts/${contractId}/complete`)).body.data.status,
    ).toBe('COMPLETED');
    expect((await migrator.job.findUniqueOrThrow({ where: { id: jobId } })).status).toBe(
      'COMPLETED',
    );

    // Double-blind reviews: hidden until both submit.
    const r1 = await as(client, 'post', `/api/v1/contracts/${contractId}/reviews`, {
      rating: 5,
      body: 'Excellent communication and solid engineering.',
    });
    expect(r1.status).toBe(201);
    expect(r1.body.data.published).toBe(false);
    expect(
      (
        await as(client, 'post', `/api/v1/contracts/${contractId}/reviews`, {
          rating: 1,
          body: 'Trying to review twice should fail.',
        })
      ).status,
    ).toBe(409);
    const beforeReveal = await as(freelancer, 'get', `/api/v1/contracts/${contractId}`);
    expect(beforeReveal.body.data.review.counterparty).toBeNull();
    const publicBefore = await as(client, 'get', `/api/v1/freelancers/${freelancer.id}`);
    expect(publicBefore.body.data.reviews).toHaveLength(0);
    const r2 = await as(freelancer, 'post', `/api/v1/contracts/${contractId}/reviews`, {
      rating: 5,
      body: 'Clear brief and quick feedback throughout.',
    });
    expect(r2.body.data.published).toBe(true);
    const publicAfter = await as(client, 'get', `/api/v1/freelancers/${freelancer.id}`);
    expect(publicAfter.body.data.reviews).toHaveLength(1);
    expect(publicAfter.body.data.stats.completedAsFreelancer).toBe(1);

    // A stranger can never review this contract.
    const stranger = await createPersona('Stranger', { client: true });
    expect(
      (
        await as(stranger, 'post', `/api/v1/contracts/${contractId}/reviews`, {
          rating: 1,
          body: 'Fake review from a stranger.',
        })
      ).status,
    ).toBe(404);
  });
});

describe('proposal rules', () => {
  it('rejects bids on own job, duplicates, closed jobs and incomplete profiles', async () => {
    const hybrid = await createPersona('Hybrid', { client: true, completeFreelancer: true });
    const ownJob = await publishedJob(hybrid);
    const own = await as(hybrid, 'post', `/api/v1/jobs/${ownJob.id}/proposals`, proposalPayload());
    expect(own.status).toBe(403);

    const job = await publishedJob(client);
    expect(
      (await as(freelancer, 'post', `/api/v1/jobs/${job.id}/proposals`, proposalPayload())).status,
    ).toBe(201);
    const dup = await as(freelancer, 'post', `/api/v1/jobs/${job.id}/proposals`, proposalPayload());
    expect(dup.status).toBe(409);

    const closed = await publishedJob(client, { status: 'CLOSED' });
    expect(
      (await as(freelancer, 'post', `/api/v1/jobs/${closed.id}/proposals`, proposalPayload()))
        .status,
    ).toBe(409);

    const notReady = await as(
      incomplete,
      'post',
      `/api/v1/jobs/${job.id}/proposals`,
      proposalPayload(),
    );
    expect(notReady.status).toBe(403);
    expect(notReady.body.error.code).toBe('PROFILE_INCOMPLETE');
  });

  it('enforces the configurable daily proposal limit', async () => {
    await migrator.platformSetting.upsert({
      where: { key: 'proposals.dailyLimit' },
      create: { key: 'proposals.dailyLimit', value: 2 },
      update: { value: 2 },
    });
    const { invalidateSettingsCache } = await import('../src/services/settings.js');
    invalidateSettingsCache();
    const bidder = await createPersona('Limited bidder', { completeFreelancer: true });
    const jobs = await Promise.all([1, 2, 3].map(() => publishedJob(client)));
    const results = [];
    for (const [i, j] of jobs.entries()) {
      results.push(
        (
          await as(
            bidder,
            'post',
            `/api/v1/jobs/${j.id}/proposals`,
            proposalPayload({ coverLetter: letter(`daily limit ${i}`) }),
          )
        ).status,
      );
    }
    expect(results).toEqual([201, 201, 422]);
    await migrator.platformSetting.delete({ where: { key: 'proposals.dailyLimit' } });
    invalidateSettingsCache();
  });

  it('server ignores attempts to set status or amounts outside the schema', async () => {
    const job = await publishedJob(client);
    const res = await as(freelancer2, 'post', `/api/v1/jobs/${job.id}/proposals`, {
      ...proposalPayload(),
      status: 'ACCEPTED',
    });
    expect(res.status).toBe(400);
  });

  it('withdrawn proposals cannot be re-opened and edits are blocked after review', async () => {
    const job = await publishedJob(client);
    const p = await as(freelancer2, 'post', `/api/v1/jobs/${job.id}/proposals`, proposalPayload());
    await as(client, 'get', `/api/v1/proposals/${p.body.data.id}`); // → UNDER_REVIEW
    const edit = await as(
      freelancer2,
      'put',
      `/api/v1/proposals/${p.body.data.id}`,
      proposalPayload({ amountMinor: '100' }),
    );
    expect(edit.status).toBe(409);
    expect(
      (await as(freelancer2, 'post', `/api/v1/proposals/${p.body.data.id}/status/withdraw`)).status,
    ).toBe(200);
    expect(
      (await as(client, 'post', `/api/v1/proposals/${p.body.data.id}/status/shortlist`)).status,
    ).toBe(409);
  });
});

describe('job state machine', () => {
  it('rejects invalid transitions and system-only actions', async () => {
    const job = await publishedJob(client, { status: 'COMPLETED' });
    expect((await as(client, 'post', `/api/v1/jobs/${job.id}/status/publish`)).status).toBe(409);
    expect((await as(client, 'post', `/api/v1/jobs/${job.id}/status/award`)).status).toBe(400);
    const cancelled = await publishedJob(client, { status: 'CANCELLED' });
    expect((await as(client, 'post', `/api/v1/jobs/${cancelled.id}/status/resume`)).status).toBe(
      409,
    );
  });

  it('closing a job rejects its open proposals', async () => {
    const job = await publishedJob(client);
    const p = await as(
      freelancer,
      'post',
      `/api/v1/jobs/${job.id}/proposals`,
      proposalPayload({ coverLetter: letter('A distinct cover letter fo') }),
    );
    expect((await as(client, 'post', `/api/v1/jobs/${job.id}/status/close`)).body.data.status).toBe(
      'CLOSED',
    );
    expect(
      (await migrator.proposal.findUniqueOrThrow({ where: { id: p.body.data.id } })).status,
    ).toBe('REJECTED');
  });
});

describe('concurrency', () => {
  it('two simultaneous awards on one job create exactly one contract', async () => {
    const job = await publishedJob(client);
    const p1 = await as(
      freelancer,
      'post',
      `/api/v1/jobs/${job.id}/proposals`,
      proposalPayload({ coverLetter: letter('Concurrency test cover let') }),
    );
    const p2 = await as(
      freelancer2,
      'post',
      `/api/v1/jobs/${job.id}/proposals`,
      proposalPayload({ coverLetter: letter('Concurrency test cover let') }),
    );
    const body = {
      startDate: '2026-12-01',
      expectedEndDate: null,
      scope: 'Concurrent award test scope text.',
      milestones: [],
    };
    const results = await Promise.all([
      as(client, 'post', `/api/v1/proposals/${p1.body.data.id}/award`, body),
      as(client, 'post', `/api/v1/proposals/${p2.body.data.id}/award`, body),
      as(client, 'post', `/api/v1/proposals/${p1.body.data.id}/award`, body),
    ]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.every((s) => s === 201 || s === 409)).toBe(true);
    expect(await migrator.contract.count({ where: { jobId: job.id } })).toBe(1);
  });

  it('retried message sends with the same clientMessageId are stored once', async () => {
    const job = await publishedJob(client);
    await as(
      freelancer,
      'post',
      `/api/v1/jobs/${job.id}/proposals`,
      proposalPayload({ coverLetter: letter('Messaging idempotency cove') }),
    );
    const conv = await as(client, 'post', '/api/v1/conversations', {
      userId: freelancer.id,
      jobId: job.id,
    });
    const payload = {
      body: 'Exactly once',
      clientMessageId: crypto.randomUUID(),
      attachmentFileIds: [],
    };
    const sends = await Promise.all(
      [1, 2, 3].map(() =>
        as(client, 'post', `/api/v1/conversations/${conv.body.data.id}/messages`, payload),
      ),
    );
    expect(sends.filter((s) => s.status === 201 || s.status === 409).length).toBe(3);
    expect(
      await migrator.message.count({ where: { clientMessageId: payload.clientMessageId } }),
    ).toBe(1);
  });
});

describe('messaging rules', () => {
  it('cannot cold-message users without an engagement, and blocks stop messages', async () => {
    const stranger = await createPersona('Cold messenger', { client: true });
    expect(
      (await as(stranger, 'post', '/api/v1/conversations', { userId: freelancer.id, jobId: null }))
        .status,
    ).toBe(403);

    const job = await publishedJob(stranger);
    await as(
      freelancer2,
      'post',
      `/api/v1/jobs/${job.id}/proposals`,
      proposalPayload({ coverLetter: letter('Blocking test cover letter') }),
    );
    const conv = await as(stranger, 'post', '/api/v1/conversations', {
      userId: freelancer2.id,
      jobId: job.id,
    });
    expect(conv.status).toBe(200);
    expect((await as(freelancer2, 'put', `/api/v1/blocks/${stranger.id}`)).status).toBe(204);
    const blocked = await as(
      stranger,
      'post',
      `/api/v1/conversations/${conv.body.data.id}/messages`,
      { body: 'hello?', clientMessageId: crypto.randomUUID(), attachmentFileIds: [] },
    );
    expect(blocked.status).toBe(403);
  });
});
