import { migrator } from './db.js';
import type { Persona } from './personas.js';

export async function categoryAndSkills() {
  const category = await migrator.category.findFirstOrThrow({
    where: { slug: 'full-stack-development' },
  });
  const skills = await migrator.skill.findMany({ take: 2, orderBy: { name: 'asc' } });
  return { categoryId: category.id, skillIds: skills.map((s) => s.id) };
}

export async function jobPayload(overrides: Record<string, unknown> = {}) {
  const { categoryId, skillIds } = await categoryAndSkills();
  return {
    title: 'Build an internal dashboard for operations',
    description:
      'We need a web dashboard that lists operational exceptions, lets coordinators assign them and resolve them, with history.',
    categoryId,
    skillIds,
    experienceLevel: 'INTERMEDIATE',
    projectType: 'FIXED',
    currency: 'INR',
    budgetMinMinor: '5000000',
    budgetMaxMinor: '8000000',
    hourlyRateMinMinor: null,
    hourlyRateMaxMinor: null,
    estimatedHours: null,
    estimatedDuration: 'ONE_TO_FOUR_WEEKS',
    deadline: null,
    proposalDeadline: null,
    visibility: 'PUBLIC',
    attachmentFileIds: [],
    ...overrides,
  };
}

export function proposalPayload(overrides: Record<string, unknown> = {}) {
  return {
    coverLetter:
      'I have built several operational dashboards with assignment workflows and audit history. I would start with a short discovery call and a written plan.',
    approach: 'Discovery, plan, weekly demos.',
    amountMinor: '6500000',
    hourlyRateMinor: null,
    estimatedHours: null,
    deliveryDays: 21,
    portfolioProjectIds: [],
    attachmentFileIds: [],
    milestones: [],
    ...overrides,
  };
}

/** A published job owned by `client`, created directly in the database. */
export async function publishedJob(client: Persona, overrides: Record<string, unknown> = {}) {
  const { categoryId, skillIds } = await categoryAndSkills();
  return migrator.job.create({
    data: {
      clientId: client.id,
      categoryId,
      title: 'Published fixture job for authorization tests',
      description: 'Fixture job description long enough to be realistic for the tests that use it.',
      experienceLevel: 'INTERMEDIATE',
      projectType: 'FIXED',
      currency: 'INR',
      budgetMinMinor: 5_000_000n,
      budgetMaxMinor: 8_000_000n,
      estimatedDuration: 'ONE_TO_FOUR_WEEKS',
      status: 'PUBLISHED',
      publishedAt: new Date(),
      skills: { create: skillIds.map((skillId) => ({ skillId })) },
      ...overrides,
    },
  });
}

export async function proposalOn(
  jobId: string,
  freelancer: Persona,
  status: 'SUBMITTED' | 'SHORTLISTED' = 'SUBMITTED',
) {
  const p = await migrator.proposal.create({
    data: {
      jobId,
      freelancerId: freelancer.id,
      coverLetter:
        'Fixture cover letter for authorization tests with enough characters to be valid.',
      coverLetterHash: `${freelancer.id.replace(/-/g, '')}${jobId.replace(/-/g, '')}`.slice(0, 64),
      currency: 'INR',
      amountMinor: 6_500_000n,
      deliveryDays: 14,
      status,
    },
  });
  await migrator.job.update({ where: { id: jobId }, data: { proposalCount: { increment: 1 } } });
  return p;
}

export async function activeContract(client: Persona, freelancer: Persona) {
  const job = await publishedJob(client, { status: 'IN_PROGRESS' });
  const proposal = await proposalOn(job.id, freelancer);
  await migrator.proposal.update({ where: { id: proposal.id }, data: { status: 'ACCEPTED' } });
  const contract = await migrator.contract.create({
    data: {
      jobId: job.id,
      proposalId: proposal.id,
      clientId: client.id,
      freelancerId: freelancer.id,
      title: job.title,
      scope: 'Fixture contract scope.',
      projectType: 'FIXED',
      currency: 'INR',
      amountMinor: 6_500_000n,
      startDate: new Date(),
      status: 'ACTIVE',
      acceptedAt: new Date(),
    },
  });
  return { job, proposal, contract };
}

export async function conversationBetween(a: Persona, b: Persona, body = 'Hello from the fixture') {
  const [low, high] = a.id < b.id ? [a, b] : [b, a];
  const conversation = await migrator.conversation.create({
    data: {
      userLowId: low.id,
      userHighId: high.id,
      lastMessageAt: new Date(),
      participants: { create: [{ userId: low.id }, { userId: high.id }] },
    },
  });
  const message = await migrator.message.create({
    data: {
      conversationId: conversation.id,
      senderId: a.id,
      body,
      clientMessageId: crypto.randomUUID(),
    },
  });
  return { conversation, message };
}
