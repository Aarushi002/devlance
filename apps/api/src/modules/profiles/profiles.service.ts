import type { ClientProfileInput, FreelancerProfileInput } from '@devlance/shared';
import { freelancerBiddingChecklist, profileCompletionPercent } from '@devlance/shared';
import type { z } from 'zod';
import type {
  certificationSchema,
  educationSchema,
  experienceSchema,
  freelancerSearchQuery,
  freelancerSkillsSchema,
} from '@devlance/shared';
import { type Prisma, prisma } from '../../db/client.js';
import type { Actor } from '../../http/context.js';
import { errors } from '../../http/errors.js';
import { assertAttachableFiles } from '../files/files.service.js';
import { canViewFreelancerProfile } from './visibility.js';

const fileUrl = (id: string | null) => (id ? `/api/v1/files/${id}/download` : null);

export async function userStats(userId: string) {
  const [stats] = await prisma.$queryRaw<
    { completed_as_freelancer: bigint; completed_as_client: bigint; active_as_freelancer: bigint }[]
  >`SELECT * FROM public_user_stats(${userId}::uuid)`;
  const rating = await prisma.review.aggregate({
    where: { revieweeId: userId, publishedAt: { not: null }, moderationState: 'ACTIVE' },
    _avg: { rating: true },
    _count: { _all: true },
  });
  return {
    completedAsFreelancer: Number(stats?.completed_as_freelancer ?? 0),
    completedAsClient: Number(stats?.completed_as_client ?? 0),
    activeContracts: Number(stats?.active_as_freelancer ?? 0),
    rating: rating._count._all > 0 ? Math.round((rating._avg.rating ?? 0) * 10) / 10 : null,
    reviewCount: rating._count._all,
  };
}

// ----------------------------------------------------------------------------- freelancer (own)

export async function getOwnFreelancerProfile(actor: Actor) {
  const profile = await prisma.freelancerProfile.findUnique({
    where: { userId: actor.userId },
    include: {
      skills: {
        include: { skill: { select: { id: true, name: true, slug: true } } },
        orderBy: { yearsExperience: 'desc' },
      },
      experiences: { orderBy: { startMonth: 'desc' } },
      educations: { orderBy: { startYear: 'desc' } },
      certifications: { orderBy: { createdAt: 'desc' } },
      primaryCategory: { select: { id: true, name: true, slug: true } },
    },
  });
  if (!profile) throw errors.capabilityRequired('freelancer');
  const snapshot = {
    headline: profile.headline,
    bio: profile.bio,
    primaryCategoryId: profile.primaryCategoryId,
    country: profile.country,
    availability: profile.availability,
    skillCount: profile.skills.length,
  };
  return {
    headline: profile.headline,
    bio: profile.bio,
    primaryCategory: profile.primaryCategory,
    hourlyRateMinor: profile.hourlyRateMinor?.toString() ?? null,
    currency: profile.currency,
    country: profile.country,
    city: profile.city,
    availability: profile.availability,
    languages: profile.languages,
    githubUrl: profile.githubUrl,
    linkedinUrl: profile.linkedinUrl,
    websiteUrl: profile.websiteUrl,
    visibility: profile.visibility,
    avatarUrl: fileUrl(profile.avatarFileId),
    skills: profile.skills.map((s) => ({ ...s.skill, yearsExperience: s.yearsExperience })),
    experiences: profile.experiences,
    educations: profile.educations,
    certifications: profile.certifications,
    checklist: freelancerBiddingChecklist(snapshot, actor.emailVerified),
    completion: profileCompletionPercent(snapshot, actor.emailVerified),
  };
}

export async function updateFreelancerProfile(actor: Actor, input: FreelancerProfileInput) {
  if (input.primaryCategoryId) {
    const category = await prisma.category.findFirst({
      where: { id: input.primaryCategoryId, active: true },
    });
    if (!category)
      throw errors.validation([{ path: 'primaryCategoryId', message: 'Unknown category' }]);
  }
  await prisma.freelancerProfile.update({
    where: { userId: actor.userId },
    data: {
      headline: input.headline,
      bio: input.bio,
      primaryCategoryId: input.primaryCategoryId,
      hourlyRateMinor: input.hourlyRateMinor === null ? null : BigInt(input.hourlyRateMinor),
      currency: input.currency,
      country: input.country,
      city: input.city,
      availability: input.availability,
      languages: input.languages as Prisma.InputJsonValue,
      githubUrl: input.githubUrl,
      linkedinUrl: input.linkedinUrl,
      websiteUrl: input.websiteUrl,
      visibility: input.visibility,
    },
  });
}

export async function setFreelancerSkills(
  actor: Actor,
  input: z.infer<typeof freelancerSkillsSchema>,
) {
  const ids = input.skills.map((s) => s.skillId);
  const valid = await prisma.skill.count({ where: { id: { in: ids }, active: true } });
  if (valid !== ids.length) throw errors.validation([{ path: 'skills', message: 'Unknown skill' }]);
  await prisma.$transaction([
    prisma.freelancerSkill.deleteMany({ where: { userId: actor.userId } }),
    prisma.freelancerSkill.createMany({
      data: input.skills.map((s) => ({
        userId: actor.userId,
        skillId: s.skillId,
        yearsExperience: s.yearsExperience,
      })),
    }),
  ]);
}

export async function setAvatar(actor: Actor, fileId: string | null) {
  await prisma.$transaction(async (tx) => {
    if (fileId) await assertAttachableFiles(tx, actor.userId, [fileId], 'AVATAR');
    if (actor.isFreelancer)
      await tx.freelancerProfile.update({
        where: { userId: actor.userId },
        data: { avatarFileId: fileId },
      });
    if (actor.isClient)
      await tx.clientProfile.update({
        where: { userId: actor.userId },
        data: { avatarFileId: fileId },
      });
    await tx.user.update({ where: { id: actor.userId }, data: { image: fileUrl(fileId) } });
  });
}

type SectionKind = 'experience' | 'education' | 'certification';
type SectionInput = {
  experience: z.infer<typeof experienceSchema>;
  education: z.infer<typeof educationSchema>;
  certification: z.infer<typeof certificationSchema>;
};
const MAX_SECTION_ITEMS = 30;

/** Create or update an experience/education/certification entry owned by the actor. */
export async function upsertSection<K extends SectionKind>(
  actor: Actor,
  kind: K,
  id: string | null,
  input: SectionInput[K],
) {
  const userId = actor.userId;
  const delegate = {
    experience: prisma.experience,
    education: prisma.education,
    certification: prisma.certification,
  }[kind] as unknown as {
    count: (args: { where: { userId: string; id?: string } }) => Promise<number>;
    create: (args: { data: Record<string, unknown> }) => Promise<{ id: string }>;
    updateMany: (args: {
      where: { id: string; userId: string };
      data: Record<string, unknown>;
    }) => Promise<{ count: number }>;
  };
  if (id) {
    // `updateMany` with the owner in the WHERE clause: another user's id simply matches nothing.
    const result = await delegate.updateMany({ where: { id, userId }, data: input });
    if (result.count === 0) throw errors.notFound(kind);
    return { id };
  }
  if ((await delegate.count({ where: { userId } })) >= MAX_SECTION_ITEMS) {
    throw errors.limitReached(`You can add up to ${MAX_SECTION_ITEMS} entries.`);
  }
  return delegate.create({ data: { ...input, userId } });
}

export async function deleteSection(actor: Actor, kind: SectionKind, id: string) {
  const where = { id, userId: actor.userId };
  const result =
    kind === 'experience'
      ? await prisma.experience.deleteMany({ where })
      : kind === 'education'
        ? await prisma.education.deleteMany({ where })
        : await prisma.certification.deleteMany({ where });
  if (result.count === 0) throw errors.notFound(kind);
}

// ----------------------------------------------------------------------------- client (own)

export async function getOwnClientProfile(actor: Actor) {
  const profile = await prisma.clientProfile.findUnique({ where: { userId: actor.userId } });
  if (!profile) throw errors.capabilityRequired('client');
  return {
    displayName: profile.displayName,
    companyName: profile.companyName,
    companySize: profile.companySize,
    websiteUrl: profile.websiteUrl,
    country: profile.country,
    about: profile.about,
    avatarUrl: fileUrl(profile.avatarFileId),
  };
}

export async function updateClientProfile(actor: Actor, input: ClientProfileInput) {
  await prisma.clientProfile.update({ where: { userId: actor.userId }, data: input });
}

// ----------------------------------------------------------------------------- public

export async function getPublicFreelancer(viewer: Actor | null, userId: string) {
  const profile = await prisma.freelancerProfile.findUnique({
    where: { userId },
    include: {
      user: { select: { name: true, status: true, createdAt: true } },
      skills: {
        include: { skill: { select: { id: true, name: true, slug: true } } },
        orderBy: { yearsExperience: 'desc' },
      },
      experiences: { orderBy: { startMonth: 'desc' } },
      educations: { orderBy: { startYear: 'desc' } },
      certifications: { orderBy: { createdAt: 'desc' } },
      primaryCategory: { select: { id: true, name: true, slug: true } },
      portfolio: {
        orderBy: { position: 'asc' },
        include: {
          attachments: {
            orderBy: { position: 'asc' },
            include: {
              file: { select: { id: true, detectedType: true, originalName: true, status: true } },
            },
          },
        },
      },
    },
  });
  // Not visible and not existing are indistinguishable to the caller.
  if (
    !profile ||
    !canViewFreelancerProfile(profile.visibility, profile.user.status, viewer, userId)
  ) {
    throw errors.notFound('profile');
  }
  const [stats, reviews] = await Promise.all([
    userStats(userId),
    prisma.review.findMany({
      where: { revieweeId: userId, publishedAt: { not: null }, moderationState: 'ACTIVE' },
      orderBy: { publishedAt: 'desc' },
      take: 10,
      select: {
        id: true,
        rating: true,
        body: true,
        publishedAt: true,
        reviewer: {
          select: {
            name: true,
            clientProfile: { select: { displayName: true, companyName: true } },
          },
        },
        projectTitle: true,
      },
    }),
  ]);
  return {
    id: userId,
    name: profile.user.name,
    memberSince: profile.user.createdAt,
    headline: profile.headline,
    bio: profile.bio,
    primaryCategory: profile.primaryCategory,
    hourlyRateMinor: profile.hourlyRateMinor?.toString() ?? null,
    currency: profile.currency,
    country: profile.country,
    city: profile.city,
    availability: profile.availability,
    languages: profile.languages,
    githubUrl: profile.githubUrl,
    linkedinUrl: profile.linkedinUrl,
    websiteUrl: profile.websiteUrl,
    avatarUrl: fileUrl(profile.avatarFileId),
    skills: profile.skills.map((s) => ({ ...s.skill, yearsExperience: s.yearsExperience })),
    experiences: profile.experiences.map(({ userId: _u, ...e }) => e),
    educations: profile.educations.map(({ userId: _u, ...e }) => e),
    certifications: profile.certifications.map(({ userId: _u, ...c }) => c),
    portfolio: profile.portfolio.map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      techStack: p.techStack,
      liveUrl: p.liveUrl,
      repoUrl: p.repoUrl,
      files: p.attachments
        .filter((a) => a.file.status === 'CLEAN')
        .map((a) => ({
          id: a.file.id,
          name: a.file.originalName,
          type: a.file.detectedType,
          url: fileUrl(a.file.id),
        })),
    })),
    stats,
    reviews: reviews.map((r) => ({
      id: r.id,
      rating: r.rating,
      body: r.body,
      publishedAt: r.publishedAt,
      projectTitle: r.projectTitle,
      reviewerName: r.reviewer.clientProfile?.displayName ?? r.reviewer.name,
    })),
  };
}

export async function searchFreelancers(
  viewer: Actor | null,
  query: z.infer<typeof freelancerSearchQuery>,
) {
  const visibilities = viewer ? (['PUBLIC', 'LOGGED_IN'] as const) : (['PUBLIC'] as const);
  const where: Prisma.FreelancerProfileWhereInput = {
    visibility: { in: [...visibilities] },
    user: { status: 'ACTIVE', emailVerified: true },
    headline: { not: '' },
    ...(query.category ? { primaryCategory: { slug: query.category } } : {}),
    ...(query.country ? { country: query.country } : {}),
    ...(query.availability ? { availability: query.availability } : {}),
    ...(query.skills.length ? { skills: { some: { skill: { slug: { in: query.skills } } } } } : {}),
  };
  if (query.q) {
    // Full-text match via the generated tsvector column; ids are then filtered by Prisma.
    const ids = await prisma.$queryRaw<{ user_id: string }[]>`
      SELECT user_id FROM freelancer_profiles
       WHERE search_vector @@ websearch_to_tsquery('english', ${query.q})
       ORDER BY ts_rank_cd(search_vector, websearch_to_tsquery('english', ${query.q})) DESC
       LIMIT 1000`;
    where.userId = { in: ids.map((r) => r.user_id) };
  }
  const [total, rows] = await Promise.all([
    prisma.freelancerProfile.count({ where }),
    prisma.freelancerProfile.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        userId: true,
        headline: true,
        hourlyRateMinor: true,
        currency: true,
        country: true,
        availability: true,
        avatarFileId: true,
        user: { select: { name: true } },
        primaryCategory: { select: { name: true, slug: true } },
        skills: {
          take: 6,
          orderBy: { yearsExperience: 'desc' },
          select: { skill: { select: { name: true, slug: true } } },
        },
      },
    }),
  ]);
  const ratings = await prisma.review.groupBy({
    by: ['revieweeId'],
    where: {
      revieweeId: { in: rows.map((r) => r.userId) },
      publishedAt: { not: null },
      moderationState: 'ACTIVE',
    },
    _avg: { rating: true },
    _count: { _all: true },
  });
  const ratingBy = new Map(ratings.map((r) => [r.revieweeId, r]));
  return {
    items: rows.map((r) => {
      const rating = ratingBy.get(r.userId);
      return {
        id: r.userId,
        name: r.user.name,
        headline: r.headline,
        hourlyRateMinor: r.hourlyRateMinor?.toString() ?? null,
        currency: r.currency,
        country: r.country,
        availability: r.availability,
        avatarUrl: fileUrl(r.avatarFileId),
        category: r.primaryCategory,
        skills: r.skills.map((s) => s.skill),
        rating: rating ? Math.round((rating._avg.rating ?? 0) * 10) / 10 : null,
        reviewCount: rating?._count._all ?? 0,
      };
    }),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}

export async function getPublicClient(userId: string) {
  const profile = await prisma.clientProfile.findUnique({
    where: { userId },
    select: {
      displayName: true,
      companyName: true,
      companySize: true,
      country: true,
      about: true,
      websiteUrl: true,
      avatarFileId: true,
      user: { select: { status: true, createdAt: true } },
    },
  });
  if (!profile || profile.user.status !== 'ACTIVE') throw errors.notFound('profile');
  const [stats, jobsPosted] = await Promise.all([
    userStats(userId),
    prisma.job.count({
      where: { clientId: userId, status: { not: 'DRAFT' }, moderationState: 'ACTIVE' },
    }),
  ]);
  return {
    id: userId,
    displayName: profile.displayName,
    companyName: profile.companyName,
    companySize: profile.companySize,
    country: profile.country,
    about: profile.about,
    websiteUrl: profile.websiteUrl,
    avatarUrl: fileUrl(profile.avatarFileId),
    memberSince: profile.user.createdAt,
    jobsPosted,
    hires: stats.completedAsClient,
    rating: stats.rating,
    reviewCount: stats.reviewCount,
  };
}
