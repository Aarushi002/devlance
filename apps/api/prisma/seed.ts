/**
 * DEVELOPMENT-ONLY sample data. Never run against staging or production.
 *
 * Safety guards: refuses to run when NODE_ENV=production or when the database host is not
 * local. All accounts use the reserved `.test` domain and share one local-only password,
 * documented in docs/local-development.md. Nothing here represents real people or companies.
 *
 *   npm run db:seed -w @devlance/api
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { hashPassword } from 'better-auth/crypto';
import { SUPER_ADMIN_ROLE_NAME } from '@devlance/shared';
import { PrismaClient, type Prisma } from '../src/generated/prisma/client.js';

/** Local development password for every seeded account (see docs/local-development.md). */
// nosemgrep: ajinabraham.njsscan.generic.hardcoded_secrets.node_password -- documented local-only seed password; the seed refuses to run against non-local databases
const DEV_PASSWORD = 'DevLance-local-2026!';

const url = process.env['MIGRATION_DATABASE_URL'] ?? '';
const host = (() => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
})();
if (
  process.env['NODE_ENV'] === 'production' ||
  !['localhost', '127.0.0.1', '::1', 'postgres'].includes(host)
) {
  console.error(
    'Refusing to seed: development seed data may only be loaded into a local database.',
  );
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);
const daysAhead = (n: number) => new Date(Date.now() + n * DAY);
const dateOnly = (d: Date) => new Date(d.toISOString().slice(0, 10));
const inr = (rupees: number) => BigInt(rupees) * 100n;

async function skillIds(slugs: string[]) {
  const rows = await prisma.skill.findMany({
    where: { slug: { in: slugs } },
    select: { id: true, slug: true },
  });
  return slugs.map((s) => {
    const row = rows.find((r) => r.slug === s);
    if (!row) throw new Error(`Unknown skill slug ${s}`);
    return row.id;
  });
}
async function categoryId(slug: string) {
  return (await prisma.category.findUniqueOrThrow({ where: { slug } })).id;
}

async function createUser(
  email: string,
  name: string,
  extra: Partial<Prisma.UserCreateInput> = {},
) {
  const password = await hashPassword(DEV_PASSWORD);
  const user = await prisma.user.create({ data: { email, name, emailVerified: true, ...extra } });
  // Better Auth's credential accounts use the user id as accountId.
  await prisma.account.create({
    data: { userId: user.id, providerId: 'credential', accountId: user.id, password },
  });
  return user;
}

async function main() {
  const existing = await prisma.user.count({ where: { email: { endsWith: '@devlance.test' } } });
  if (existing > 0) {
    console.log('Sample data already present (users @devlance.test exist). Nothing to do.');
    return;
  }

  // ---------------------------------------------------------------- people
  const clientA = await createUser('client.a@devlance.test', 'Ananya Rao', {
    primaryRole: 'CLIENT',
    activeWorkspace: 'CLIENT',
  });
  const clientB = await createUser('client.b@devlance.test', 'Rohan Mehta', {
    primaryRole: 'CLIENT',
    activeWorkspace: 'CLIENT',
  });
  const clientC = await createUser('client.c@devlance.test', 'Meera Iyer', {
    primaryRole: 'CLIENT',
    activeWorkspace: 'CLIENT',
  });
  const freeA = await createUser('freelancer.a@devlance.test', 'Arjun Nair', {
    primaryRole: 'FREELANCER',
    activeWorkspace: 'FREELANCER',
  });
  const freeB = await createUser('freelancer.b@devlance.test', 'Priya Sharma', {
    primaryRole: 'FREELANCER',
    activeWorkspace: 'FREELANCER',
  });
  const freeC = await createUser('freelancer.c@devlance.test', 'Karthik Subramanian', {
    primaryRole: 'FREELANCER',
    activeWorkspace: 'FREELANCER',
  });
  const freeD = await createUser('freelancer.d@devlance.test', 'Sara Fernandes', {
    primaryRole: 'FREELANCER',
    activeWorkspace: 'FREELANCER',
  });
  const freeE = await createUser('freelancer.e@devlance.test', 'Vikram Joshi', {
    primaryRole: 'FREELANCER',
    activeWorkspace: 'FREELANCER',
  });
  const hybrid = await createUser('hybrid@devlance.test', 'Neha Kapoor', {
    primaryRole: 'FREELANCER',
    activeWorkspace: 'FREELANCER',
  });
  const admin = await createUser('admin@devlance.test', 'Local Admin');
  const moderator = await createUser('moderator@devlance.test', 'Local Moderator');
  const suspended = await createUser('suspended@devlance.test', 'Suspended Sample', {
    status: 'SUSPENDED',
    suspendedAt: daysAgo(3),
  });
  await createUser('unverified@devlance.test', 'Unverified Sample', { emailVerified: false });

  // ---------------------------------------------------------------- staff
  const superRole = await prisma.staffRole.findFirstOrThrow({
    where: { name: SUPER_ADMIN_ROLE_NAME },
  });
  await prisma.userStaffRole.create({ data: { userId: admin.id, roleId: superRole.id } });
  const modRole = await prisma.staffRole.create({
    data: {
      name: 'Moderator',
      description: 'Reviews reports and moderates jobs and reviews.',
      permissions: {
        create: [
          'reports.read',
          'reports.manage',
          'jobs.moderate',
          'reviews.moderate',
          'users.read',
          'metrics.read',
        ].map((permission) => ({ permission })),
      },
    },
  });
  await prisma.userStaffRole.create({
    data: { userId: moderator.id, roleId: modRole.id, grantedById: admin.id },
  });

  // ---------------------------------------------------------------- client profiles
  const clients: [typeof clientA, Prisma.ClientProfileCreateWithoutUserInput][] = [
    [
      clientA,
      {
        displayName: 'Ananya Rao',
        companyName: 'Kestrel Freight (sample)',
        companySize: 'MEDIUM',
        country: 'IN',
        about: 'Operations lead at a regional logistics company modernising its internal tools.',
      },
    ],
    [
      clientB,
      {
        displayName: 'Rohan Mehta',
        companyName: 'Lattice Clinics (sample)',
        companySize: 'SMALL',
        country: 'IN',
        about: 'Runs product for a chain of outpatient clinics.',
      },
    ],
    [
      clientC,
      {
        displayName: 'Meera Iyer',
        companyName: null,
        companySize: 'SOLO',
        country: 'IN',
        about: 'Independent founder building a booking product for yoga studios.',
      },
    ],
    [
      hybrid,
      {
        displayName: 'Neha Kapoor',
        companyName: 'Kapoor Studio (sample)',
        companySize: 'SOLO',
        country: 'IN',
        about: 'Designer-developer who also hires help for larger builds.',
      },
    ],
  ];
  for (const [user, profile] of clients)
    await prisma.clientProfile.create({ data: { ...profile, user: { connect: { id: user.id } } } });

  // ---------------------------------------------------------------- freelancer profiles
  const freelancerData = [
    {
      user: freeA,
      category: 'full-stack-development',
      headline: 'Full-stack engineer for B2B SaaS and internal tools',
      rate: 2200,
      city: 'Kochi',
      availability: 'FULL_TIME' as const,
      skills: ['react', 'typescript', 'node-js', 'postgresql', 'next-js', 'graphql'],
      bio: 'I build web applications end to end, from the database schema to the last pixel. Eight years shipping B2B products: dashboards, admin tools, billing flows and integrations. I write tests, document decisions and leave codebases easier to work on than I found them.',
    },
    {
      user: freeB,
      category: 'mobile-app-development',
      headline: 'Flutter and React Native developer for consumer apps',
      rate: 1800,
      city: 'Pune',
      availability: 'PART_TIME' as const,
      skills: ['flutter', 'react-native', 'kotlin', 'swift', 'expo'],
      bio: 'Mobile developer focused on fast, accessible consumer apps. I have taken six apps from prototype to the stores, including offline-first booking and fitness tracking apps, and I care about release pipelines, crash reporting and app-store review readiness.',
    },
    {
      user: freeC,
      category: 'devops-cloud',
      headline: 'DevOps engineer: AWS, Kubernetes and CI/CD that stays green',
      rate: 2600,
      city: 'Bengaluru',
      availability: 'LIMITED' as const,
      skills: [
        'aws',
        'kubernetes',
        'terraform',
        'docker',
        'github-actions',
        'linux-administration',
      ],
      bio: 'I design and run infrastructure for small teams that cannot afford a full-time platform engineer. Infrastructure as code, sensible alerting, cost reviews and runbooks your team can actually follow at 3 a.m.',
    },
    {
      user: freeD,
      category: 'frontend-development',
      headline: 'Frontend developer specialising in accessible design systems',
      rate: 1600,
      city: 'Goa',
      availability: 'FULL_TIME' as const,
      skills: [
        'react',
        'typescript',
        'tailwind-css',
        'web-accessibility',
        'storybook',
        'figma-to-code',
      ],
      bio: 'I turn Figma files into production-ready component libraries with real accessibility, not just colour contrast. Previously frontend lead at an agency; now independent and working with product teams on design systems and complex forms.',
    },
    {
      user: freeE,
      category: 'backend-development',
      headline: 'Backend engineer for APIs, payments and data pipelines',
      rate: 2400,
      city: 'Jaipur',
      availability: 'FULL_TIME' as const,
      skills: ['go', 'postgresql', 'rest-api-design', 'redis', 'python', 'docker'],
      bio: 'Backend engineer with a focus on reliable APIs. I have built payment reconciliation services, webhook processors and reporting pipelines handling millions of rows a day, with careful attention to idempotency and observability.',
    },
    {
      user: hybrid,
      category: 'ui-ux-implementation',
      headline: 'Design-minded developer for marketing sites and product UI',
      rate: 1500,
      city: 'Delhi',
      availability: 'PART_TIME' as const,
      skills: ['figma-to-code', 'react', 'animation', 'responsive-design', 'wordpress'],
      bio: 'I sit between design and engineering: I can take a brief to a clickable prototype and then to a fast, well-structured site. Comfortable with React for product UI and WordPress when the client needs to edit content themselves.',
    },
  ];
  for (const f of freelancerData) {
    const ids = await skillIds(f.skills);
    await prisma.freelancerProfile.create({
      data: {
        userId: f.user.id,
        headline: f.headline,
        bio: f.bio,
        primaryCategoryId: await categoryId(f.category),
        hourlyRateMinor: inr(f.rate),
        country: 'IN',
        city: f.city,
        availability: f.availability,
        languages: [
          { name: 'English', level: 'FLUENT' },
          { name: 'Hindi', level: 'CONVERSATIONAL' },
        ],
        githubUrl: `https://github.com/example-${f.user.name.split(' ')[0]?.toLowerCase()}`,
        visibility: 'PUBLIC',
        skills: {
          create: ids.map((skillId, i) => ({ skillId, yearsExperience: Math.max(1, 7 - i) })),
        },
        experiences: {
          create: [
            {
              title: 'Senior engineer',
              company: 'Sample Software Pvt Ltd',
              location: 'India',
              startMonth: '2019-04',
              endMonth: '2023-03',
              description: 'Led a small team building internal products.',
            },
          ],
        },
        portfolio: {
          create: [
            {
              title: 'Operations dashboard for a logistics team',
              description:
                'A real-time dashboard that replaced six spreadsheets: shipment tracking, exception queues and weekly reporting.',
              techStack: f.skills.slice(0, 3).map((s) => s.replace(/-/g, ' ')),
              liveUrl: 'https://example.com/dashboard',
              position: 0,
            },
            {
              title: 'Customer self-service portal',
              description:
                'Customer-facing portal for booking, invoices and support requests with role-based access for company accounts.',
              techStack: f.skills.slice(1, 4).map((s) => s.replace(/-/g, ' ')),
              repoUrl: 'https://github.com/example/portal',
              position: 1,
            },
          ],
        },
      },
    });
  }

  // ---------------------------------------------------------------- jobs
  interface JobSeed {
    client: typeof clientA;
    title: string;
    category: string;
    skills: string[];
    type: 'FIXED' | 'HOURLY';
    min?: number;
    max: number;
    hours?: number;
    level: 'ENTRY' | 'INTERMEDIATE' | 'EXPERT';
    duration:
      'LESS_THAN_WEEK' | 'ONE_TO_FOUR_WEEKS' | 'ONE_TO_THREE_MONTHS' | 'THREE_TO_SIX_MONTHS';
    status: 'DRAFT' | 'PUBLISHED' | 'PAUSED' | 'AWARDED' | 'IN_PROGRESS' | 'COMPLETED' | 'CLOSED';
    posted: number;
    description: string;
  }
  const jobSeeds: JobSeed[] = [
    {
      client: clientA,
      title: 'Build a shipment exception dashboard for our operations team',
      category: 'full-stack-development',
      skills: ['react', 'node-js', 'postgresql'],
      type: 'FIXED',
      min: 150000,
      max: 220000,
      level: 'EXPERT',
      duration: 'ONE_TO_THREE_MONTHS',
      status: 'IN_PROGRESS',
      posted: 40,
      description:
        'Our operations team tracks delayed and damaged shipments in spreadsheets. We need a web dashboard that pulls exceptions from our existing PostgreSQL database, lets coordinators assign and resolve them, and produces a weekly summary for management.\n\nScope:\n- Authentication with our existing Google Workspace accounts\n- Exception list with filters, assignment and status history\n- Weekly PDF summary\n\nWe will provide read-only database access in a staging environment.',
    },
    {
      client: clientA,
      title: 'Flutter driver app for proof-of-delivery photos',
      category: 'mobile-app-development',
      skills: ['flutter', 'kotlin', 'swift'],
      type: 'FIXED',
      min: 120000,
      max: 180000,
      level: 'INTERMEDIATE',
      duration: 'ONE_TO_THREE_MONTHS',
      status: 'PUBLISHED',
      posted: 3,
      description:
        'Drivers need a simple Android and iOS app to capture proof-of-delivery photos and signatures, working offline in areas with poor coverage and syncing later. The backend API already exists and is documented with OpenAPI.\n\nWe care most about reliability offline and a very simple interface for drivers who are not tech-savvy.',
    },
    {
      client: clientB,
      title: 'Patient appointment reminders via WhatsApp and SMS',
      category: 'workflow-automation',
      skills: ['n8n', 'python-scripting', 'webhooks'],
      type: 'HOURLY',
      min: 900,
      max: 1500,
      hours: 60,
      level: 'INTERMEDIATE',
      duration: 'ONE_TO_FOUR_WEEKS',
      status: 'PUBLISHED',
      posted: 1,
      description:
        'We run eight outpatient clinics and want automated appointment reminders 24 hours and 2 hours before each visit, with a simple way for patients to confirm or cancel. Appointments live in our clinic management system, which exposes a REST API.\n\nPrivacy matters: messages must not include diagnosis or treatment details.',
    },
    {
      client: clientB,
      title: 'Harden our AWS setup and add proper CI/CD',
      category: 'devops-cloud',
      skills: ['aws', 'terraform', 'github-actions'],
      type: 'HOURLY',
      min: 2000,
      max: 3000,
      hours: 80,
      level: 'EXPERT',
      duration: 'ONE_TO_THREE_MONTHS',
      status: 'PUBLISHED',
      posted: 6,
      description:
        'Our infrastructure was set up by hand three years ago. We want it captured in Terraform, least-privilege IAM, encrypted backups with a tested restore, and GitHub Actions pipelines with staging and production environments.',
    },
    {
      client: clientC,
      title: 'Booking website for a small chain of yoga studios',
      category: 'frontend-development',
      skills: ['next-js', 'tailwind-css', 'web-accessibility'],
      type: 'FIXED',
      min: 60000,
      max: 90000,
      level: 'INTERMEDIATE',
      duration: 'ONE_TO_FOUR_WEEKS',
      status: 'PUBLISHED',
      posted: 2,
      description:
        'Three studios, around 40 classes a week. Visitors should be able to browse the timetable, book a class and receive a confirmation email. Studio managers need a simple admin page to add classes and see bookings. Design is ready in Figma.',
    },
    {
      client: clientC,
      title: 'Fix intermittent login failures on our React Native app',
      category: 'bug-fixing',
      skills: ['react-native', 'debugging'],
      type: 'FIXED',
      max: 25000,
      level: 'EXPERT',
      duration: 'LESS_THAN_WEEK',
      status: 'COMPLETED',
      posted: 60,
      description:
        'Roughly one in twenty users is logged out unexpectedly after the app returns from the background. We suspect token refresh. Need a diagnosis, a fix and a short write-up.',
    },
    {
      client: clientA,
      title: 'Migrate our marketing site from WordPress to a static site',
      category: 'website-maintenance',
      skills: ['wordpress', 'website-migration', 'next-js'],
      type: 'FIXED',
      min: 40000,
      max: 70000,
      level: 'INTERMEDIATE',
      duration: 'ONE_TO_FOUR_WEEKS',
      status: 'AWARDED',
      posted: 12,
      description:
        'About 60 pages and 200 blog posts. Keep URLs stable, set up redirects where needed, and keep editing simple for the marketing team through a headless CMS.',
    },
    {
      client: clientB,
      title: 'Accessibility audit and fixes for our patient portal',
      category: 'ui-ux-implementation',
      skills: ['web-accessibility', 'react'],
      type: 'FIXED',
      min: 50000,
      max: 80000,
      level: 'EXPERT',
      duration: 'ONE_TO_FOUR_WEEKS',
      status: 'PAUSED',
      posted: 9,
      description:
        'Audit our patient portal against WCAG 2.2 AA, prioritise issues and fix the critical ones in our React codebase.',
    },
    {
      client: hybrid,
      title: 'Go microservice for invoice PDF generation',
      category: 'backend-development',
      skills: ['go', 'rest-api-design', 'docker'],
      type: 'FIXED',
      min: 45000,
      max: 65000,
      level: 'INTERMEDIATE',
      duration: 'ONE_TO_FOUR_WEEKS',
      status: 'PUBLISHED',
      posted: 4,
      description:
        'A small service that receives invoice data as JSON and returns a branded PDF. Must handle Indian GST formats and multiple currencies, and come with tests and a Dockerfile.',
    },
    {
      client: clientA,
      title: 'Playwright test suite for our customer portal',
      category: 'testing-qa',
      skills: ['playwright', 'typescript'],
      type: 'HOURLY',
      min: 1200,
      max: 1800,
      hours: 40,
      level: 'INTERMEDIATE',
      duration: 'ONE_TO_FOUR_WEEKS',
      status: 'PUBLISHED',
      posted: 8,
      description:
        'Write end-to-end tests for the ten most important journeys in our customer portal and run them in GitHub Actions on every pull request.',
    },
    {
      client: clientB,
      title: 'RAG assistant over our internal clinic protocols',
      category: 'ai-integrations',
      skills: ['llm-integration', 'retrieval-augmented-generation', 'vector-databases'],
      type: 'FIXED',
      min: 100000,
      max: 160000,
      level: 'EXPERT',
      duration: 'ONE_TO_THREE_MONTHS',
      status: 'DRAFT',
      posted: 0,
      description:
        'Draft: internal assistant for staff to search clinical operating procedures. Must never answer outside the provided documents and must cite sources.',
    },
    {
      client: clientC,
      title: 'Shopify theme customisation for a tea brand',
      category: 'shopify-development',
      skills: ['shopify', 'shopify-liquid'],
      type: 'FIXED',
      min: 30000,
      max: 45000,
      level: 'ENTRY',
      duration: 'ONE_TO_FOUR_WEEKS',
      status: 'CLOSED',
      posted: 35,
      description:
        'Customise the Dawn theme to match our brand guide and add a subscription option for monthly tea boxes.',
    },
  ];

  const jobs: Record<string, string> = {};
  for (const j of jobSeeds) {
    const ids = await skillIds(j.skills);
    const publishedAt = j.status === 'DRAFT' ? null : daysAgo(j.posted);
    const job = await prisma.job.create({
      data: {
        clientId: j.client.id,
        categoryId: await categoryId(j.category),
        title: j.title,
        description: j.description,
        experienceLevel: j.level,
        projectType: j.type,
        currency: 'INR',
        ...(j.type === 'FIXED'
          ? { budgetMinMinor: j.min ? inr(j.min) : null, budgetMaxMinor: inr(j.max) }
          : {
              hourlyRateMinMinor: j.min ? inr(j.min) : null,
              hourlyRateMaxMinor: inr(j.max),
              estimatedHours: j.hours ?? null,
            }),
        estimatedDuration: j.duration,
        proposalDeadline: j.status === 'PUBLISHED' ? dateOnly(daysAhead(14)) : null,
        visibility: 'PUBLIC',
        status: j.status,
        publishedAt,
        closedAt: ['COMPLETED', 'CLOSED'].includes(j.status)
          ? daysAgo(Math.max(1, j.posted - 20))
          : null,
        createdAt: publishedAt ?? new Date(),
        skills: { create: ids.map((skillId) => ({ skillId })) },
      },
    });
    jobs[j.title] = job.id;
  }

  // ---------------------------------------------------------------- proposals
  const proposal = async (
    jobTitle: string,
    freelancer: typeof freeA,
    status: 'SUBMITTED' | 'UNDER_REVIEW' | 'SHORTLISTED' | 'ACCEPTED' | 'REJECTED',
    amount: { fixed?: number; hourly?: number; hours?: number },
    days: number,
    letter: string,
  ) => {
    const jobId = jobs[jobTitle];
    if (!jobId) throw new Error(`job ${jobTitle}`);
    const p = await prisma.proposal.create({
      data: {
        jobId,
        freelancerId: freelancer.id,
        coverLetter: letter,
        coverLetterHash: Buffer.from(letter).toString('hex').slice(0, 64).padEnd(64, '0'),
        approach:
          'Week one: discovery and a short technical plan for your review. Then weekly demos of working software, with tests and a deployment you can run without me.',
        currency: 'INR',
        amountMinor: amount.fixed ? inr(amount.fixed) : null,
        hourlyRateMinor: amount.hourly ? inr(amount.hourly) : null,
        estimatedHours: amount.hours ?? null,
        deliveryDays: days,
        status,
        createdAt: daysAgo(2),
      },
    });
    await prisma.job.update({ where: { id: jobId }, data: { proposalCount: { increment: 1 } } });
    return p;
  };

  const letter = (focus: string) =>
    `Hello, I read your brief carefully. ${focus} I have delivered similar work recently and can share the code structure and test approach on a call. I would start with a short discovery session to confirm the scope and the data you already have, then send a written plan with milestones before writing any code. I keep work visible through weekly demos and a shared task board.`;

  const pDashboard = await proposal(
    'Build a shipment exception dashboard for our operations team',
    freeA,
    'ACCEPTED',
    { fixed: 195000 },
    45,
    letter(
      'The exception workflow you describe maps well onto a queue with assignment and an audit trail.',
    ),
  );
  await proposal(
    'Build a shipment exception dashboard for our operations team',
    freeE,
    'REJECTED',
    { fixed: 210000 },
    50,
    letter(
      'I would build the backend in Go for predictable performance on large exception volumes.',
    ),
  );
  await proposal(
    'Flutter driver app for proof-of-delivery photos',
    freeB,
    'SHORTLISTED',
    { fixed: 165000 },
    50,
    letter(
      'Offline-first photo capture with background sync is exactly what my last two apps needed.',
    ),
  );
  await proposal(
    'Flutter driver app for proof-of-delivery photos',
    freeA,
    'SUBMITTED',
    { fixed: 175000 },
    55,
    letter('I would pair Flutter with a small sync queue so no proof-of-delivery is ever lost.'),
  );
  await proposal(
    'Patient appointment reminders via WhatsApp and SMS',
    freeE,
    'UNDER_REVIEW',
    { hourly: 1300, hours: 55 },
    20,
    letter(
      'Reminder pipelines need idempotency so patients never receive duplicates; I would design for that from day one.',
    ),
  );
  await proposal(
    'Harden our AWS setup and add proper CI/CD',
    freeC,
    'SHORTLISTED',
    { hourly: 2600, hours: 75 },
    45,
    letter('I have migrated three hand-built AWS accounts into Terraform without downtime.'),
  );
  await proposal(
    'Booking website for a small chain of yoga studios',
    freeD,
    'SUBMITTED',
    { fixed: 78000 },
    25,
    letter(
      'Your Figma file looks well structured; I would build the timetable as accessible, keyboard-friendly components.',
    ),
  );
  await proposal(
    'Booking website for a small chain of yoga studios',
    hybrid,
    'SUBMITTED',
    { fixed: 72000 },
    28,
    letter('I can match the design closely and keep the admin page simple for studio managers.'),
  );
  const pLogin = await proposal(
    'Fix intermittent login failures on our React Native app',
    freeB,
    'ACCEPTED',
    { fixed: 22000 },
    5,
    letter(
      'This sounds like a race between token refresh and app resume; I have fixed the same issue before.',
    ),
  );
  const pMigration = await proposal(
    'Migrate our marketing site from WordPress to a static site',
    hybrid,
    'SHORTLISTED',
    { fixed: 62000 },
    21,
    letter(
      'I would export content to a headless CMS and preserve every existing URL with a redirect map.',
    ),
  );
  await proposal(
    'Playwright test suite for our customer portal',
    freeD,
    'SUBMITTED',
    { hourly: 1500, hours: 38 },
    20,
    letter('I would start with the journeys that cause the most support tickets.'),
  );

  // ---------------------------------------------------------------- contracts
  const dashJob = jobs['Build a shipment exception dashboard for our operations team']!;
  const active = await prisma.contract.create({
    data: {
      jobId: dashJob,
      proposalId: pDashboard.id,
      clientId: clientA.id,
      freelancerId: freeA.id,
      title: 'Build a shipment exception dashboard for our operations team',
      scope:
        'Exception dashboard with Google sign-in, assignment workflow, history and weekly PDF summary, delivered in three milestones.',
      projectType: 'FIXED',
      currency: 'INR',
      amountMinor: inr(195000),
      startDate: dateOnly(daysAgo(30)),
      expectedEndDate: dateOnly(daysAhead(20)),
      status: 'SUBMITTED_FOR_REVIEW',
      acceptedAt: daysAgo(30),
      milestones: {
        create: [
          {
            title: 'Data model and exception list',
            description: 'Schema, API and list view with filters.',
            amountMinor: inr(65000),
            dueDate: dateOnly(daysAgo(15)),
            position: 0,
            status: 'APPROVED',
            approvedAt: daysAgo(14),
          },
          {
            title: 'Assignment workflow and history',
            description: 'Assign, resolve, comment, audit trail.',
            amountMinor: inr(80000),
            dueDate: dateOnly(daysAhead(2)),
            position: 1,
            status: 'SUBMITTED',
          },
          {
            title: 'Weekly PDF summary and handover',
            description: 'Scheduled report, documentation, handover call.',
            amountMinor: inr(50000),
            dueDate: dateOnly(daysAhead(20)),
            position: 2,
            status: 'PENDING',
          },
        ],
      },
      events: {
        create: [
          { actorId: clientA.id, type: 'contract.offered', createdAt: daysAgo(31) },
          { actorId: freeA.id, type: 'contract.accepted', createdAt: daysAgo(30) },
          { actorId: freeA.id, type: 'deliverable.submitted', createdAt: daysAgo(16) },
          { actorId: clientA.id, type: 'deliverable.approved', createdAt: daysAgo(14) },
          { actorId: freeA.id, type: 'deliverable.submitted', createdAt: daysAgo(1) },
        ],
      },
    },
    include: { milestones: true },
  });
  await prisma.deliverable.create({
    data: {
      contractId: active.id,
      milestoneId: active.milestones[0]!.id,
      submittedById: freeA.id,
      note: 'Milestone 1 is deployed to staging. Login with the test account in the handover notes.',
      status: 'APPROVED',
      reviewNote: 'Looks good, approved.',
      reviewedAt: daysAgo(14),
      createdAt: daysAgo(16),
    },
  });
  await prisma.deliverable.create({
    data: {
      contractId: active.id,
      milestoneId: active.milestones[1]!.id,
      submittedById: freeA.id,
      note: 'Assignment workflow is ready for review on staging. Every status change is now recorded in the history panel.',
      status: 'SUBMITTED',
      createdAt: daysAgo(1),
    },
  });

  const loginJob = jobs['Fix intermittent login failures on our React Native app']!;
  const completed = await prisma.contract.create({
    data: {
      jobId: loginJob,
      proposalId: pLogin.id,
      clientId: clientC.id,
      freelancerId: freeB.id,
      title: 'Fix intermittent login failures on our React Native app',
      scope: 'Diagnose and fix unexpected logouts after app resume; written root-cause summary.',
      projectType: 'FIXED',
      currency: 'INR',
      amountMinor: inr(22000),
      startDate: dateOnly(daysAgo(50)),
      status: 'COMPLETED',
      acceptedAt: daysAgo(50),
      completedAt: daysAgo(44),
      events: {
        create: [
          { actorId: freeB.id, type: 'contract.accepted', createdAt: daysAgo(50) },
          { actorId: clientC.id, type: 'contract.completed', createdAt: daysAgo(44) },
        ],
      },
    },
  });
  await prisma.review.createMany({
    data: [
      {
        contractId: completed.id,
        reviewerId: clientC.id,
        revieweeId: freeB.id,
        projectTitle: 'Fix intermittent login failures on our React Native app',
        rating: 5,
        body: 'Found the root cause within a day and explained it clearly. The fix has held up for weeks.',
        publishedAt: daysAgo(43),
        createdAt: daysAgo(44),
      },
      {
        contractId: completed.id,
        reviewerId: freeB.id,
        revieweeId: clientC.id,
        projectTitle: 'Fix intermittent login failures on our React Native app',
        rating: 5,
        body: 'Clear brief, quick access to logs and fast feedback. Would happily work together again.',
        publishedAt: daysAgo(43),
        createdAt: daysAgo(43),
      },
    ],
  });

  const migrationJob = jobs['Migrate our marketing site from WordPress to a static site']!;
  await prisma.contract.create({
    data: {
      jobId: migrationJob,
      proposalId: pMigration.id,
      clientId: clientA.id,
      freelancerId: hybrid.id,
      title: 'Migrate our marketing site from WordPress to a static site',
      scope: 'Content export, static site build, redirect map and CMS setup.',
      projectType: 'FIXED',
      currency: 'INR',
      amountMinor: inr(62000),
      startDate: dateOnly(daysAhead(3)),
      status: 'PENDING_ACCEPTANCE',
      events: {
        create: [{ actorId: clientA.id, type: 'contract.offered', createdAt: daysAgo(1) }],
      },
    },
  });

  // ---------------------------------------------------------------- messaging
  const conversation = async (
    a: typeof freeA,
    b: typeof freeA,
    jobTitle: string | null,
    lines: [typeof freeA, string, number][],
  ) => {
    const [low, high] = a.id < b.id ? [a, b] : [b, a];
    const conv = await prisma.conversation.create({
      data: {
        userLowId: low.id,
        userHighId: high.id,
        jobId: jobTitle ? (jobs[jobTitle] ?? null) : null,
        lastMessageAt: daysAgo(Math.min(...lines.map((l) => l[2]))),
        participants: {
          create: [
            { userId: low.id, lastReadAt: daysAgo(1) },
            { userId: high.id, lastReadAt: daysAgo(3) },
          ],
        },
      },
    });
    for (const [sender, body, ago] of lines) {
      await prisma.message.create({
        data: {
          conversationId: conv.id,
          senderId: sender.id,
          body,
          clientMessageId: crypto.randomUUID(),
          createdAt: new Date(Date.now() - ago * DAY),
        },
      });
    }
  };
  await conversation(
    clientA,
    freeA,
    'Build a shipment exception dashboard for our operations team',
    [
      [clientA, 'Thanks for the walkthrough yesterday. The team liked the history panel.', 2.2],
      [
        freeA,
        'Glad it helped. I have submitted milestone 2 for review; the staging link is in the deliverable note.',
        1,
      ],
      [clientA, 'Great, I will go through it with the coordinators this afternoon.', 0.8],
    ],
  );
  await conversation(clientA, freeB, 'Flutter driver app for proof-of-delivery photos', [
    [
      clientA,
      'You are on our shortlist. Could you share how you handle photo uploads when the phone is offline for a full day?',
      1.5,
    ],
    [
      freeB,
      'Photos are written to an encrypted local queue and uploaded with retries once a connection is available. I can show you a short demo.',
      1.2,
    ],
  ]);
  await conversation(
    clientA,
    hybrid,
    'Migrate our marketing site from WordPress to a static site',
    [
      [
        clientA,
        'I have sent you the contract offer. Start date is flexible if you need a few more days.',
        1,
      ],
    ],
  );

  // ---------------------------------------------------------------- notifications & saved jobs
  await prisma.notification.createMany({
    data: [
      {
        userId: clientA.id,
        type: 'DELIVERABLE_SUBMITTED',
        title: 'Work submitted on "Build a shipment exception dashboard for our operations team"',
        body: 'Review the deliverable and approve it or request changes.',
        link: `/app/contracts/${active.id}`,
        dedupeKey: 'seed-1',
        createdAt: daysAgo(1),
      },
      {
        userId: clientA.id,
        type: 'PROPOSAL_RECEIVED',
        title: 'New proposal for "Flutter driver app for proof-of-delivery photos"',
        link: `/app/client/jobs/${jobs['Flutter driver app for proof-of-delivery photos']}`,
        dedupeKey: 'seed-2',
        createdAt: daysAgo(2),
      },
      {
        userId: freeB.id,
        type: 'PROPOSAL_SHORTLISTED',
        title: 'You were shortlisted for "Flutter driver app for proof-of-delivery photos"',
        link: '/app/proposals',
        dedupeKey: 'seed-3',
        createdAt: daysAgo(1.6),
      },
      {
        userId: hybrid.id,
        type: 'CONTRACT_OFFERED',
        title: 'Contract offer for "Migrate our marketing site from WordPress to a static site"',
        link: '/app/contracts',
        dedupeKey: 'seed-4',
        createdAt: daysAgo(1),
      },
      {
        userId: freeA.id,
        type: 'MILESTONE_UPDATED',
        title: 'Work approved on "Build a shipment exception dashboard for our operations team"',
        link: `/app/contracts/${active.id}`,
        dedupeKey: 'seed-5',
        readAt: daysAgo(13),
        createdAt: daysAgo(14),
      },
    ],
  });
  await prisma.savedJob.createMany({
    data: [
      { userId: freeD.id, jobId: jobs['Patient appointment reminders via WhatsApp and SMS']! },
      { userId: freeC.id, jobId: jobs['Go microservice for invoice PDF generation']! },
    ],
  });
  await prisma.report.create({
    data: {
      reporterId: freeD.id,
      targetType: 'JOB',
      targetId: jobs['Shopify theme customisation for a tea brand']!,
      targetUserId: clientC.id,
      category: 'SPAM',
      details: 'Sample report for testing the moderation queue (development data).',
      evidenceSnapshot: { title: 'Shopify theme customisation for a tea brand' },
      dueAt: daysAhead(1),
    },
  });

  console.log('\nDevelopment sample data created.');
  console.log('Accounts (password documented in docs/local-development.md):');
  for (const u of [
    clientA,
    clientB,
    clientC,
    freeA,
    freeB,
    freeC,
    freeD,
    freeE,
    hybrid,
    admin,
    moderator,
    suspended,
  ])
    console.log(`  ${u.email}`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
