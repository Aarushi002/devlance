/**
 * Secure provisioning of a super administrator (owner decision C4). There is NO other way to
 * create one: public registration cannot, and the admin UI can only assign roles to existing
 * users when the caller already holds `admins.manage`.
 *
 *   npm run admin:provision -- --email owner@example.com
 *
 * Requirements: the account must already exist (registered through the normal sign-up flow) and
 * have a verified email. Runs with MIGRATION_DATABASE_URL (owner credentials) so it works before
 * any administrator exists. No password is created, printed or stored by this script.
 */
import { createInterface } from 'node:readline/promises';
import { PrismaPg } from '@prisma/adapter-pg';
import { SUPER_ADMIN_ROLE_NAME } from '@devlance/shared';
import { PrismaClient } from '../generated/prisma/client.js';

const args = process.argv.slice(2);
const emailIndex = args.indexOf('--email');
const email = emailIndex >= 0 ? args[emailIndex + 1]?.trim().toLowerCase() : undefined;
const assumeYes = args.includes('--yes');

if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Usage: npm run admin:provision -- --email you@example.com [--yes]');
  process.exit(1);
}
const url = process.env['MIGRATION_DATABASE_URL'];
if (!url) {
  console.error('MIGRATION_DATABASE_URL is required (owner/migrator credentials).');
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

try {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, name: true, emailVerified: true, status: true, twoFactorEnabled: true },
  });
  if (!user)
    throw new Error(
      'No account with that email. Register through the website first, then run this again.',
    );
  if (!user.emailVerified) throw new Error('Verify the account email address first.');
  if (user.status !== 'ACTIVE')
    throw new Error(`Account status is ${user.status}; it must be ACTIVE.`);

  const role = await prisma.staffRole.findFirst({
    where: { name: SUPER_ADMIN_ROLE_NAME, isSystem: true },
  });
  if (!role)
    throw new Error('Built-in super administrator role is missing. Run database migrations first.');

  if (!assumeYes) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(
      `Grant SUPER ADMINISTRATOR to ${user.name} <${email}>? Type "yes" to confirm: `,
    );
    rl.close();
    if (answer.trim().toLowerCase() !== 'yes') throw new Error('Cancelled.');
  }

  await prisma.$transaction(async (tx) => {
    await tx.userStaffRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: role.id } },
      create: { userId: user.id, roleId: role.id },
      update: {},
    });
    // Recorded through the same hash-chained audit log the API uses.
    const { createHash } = await import('node:crypto');
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('audit_logs_chain'))`;
    const last = await tx.auditLog.findFirst({ orderBy: { seq: 'desc' }, select: { hash: true } });
    const createdAt = new Date();
    const prevHash = last?.hash ?? null;
    const entry = {
      prevHash,
      actorId: null,
      actorLabel: 'system:cli',
      action: 'staff_role.assign',
      targetType: 'user',
      targetId: user.id,
      reason: 'Provisioned via CLI',
      before: null,
      after: { role: SUPER_ADMIN_ROLE_NAME },
      createdAt: createdAt.toISOString(),
    };
    const hash = createHash('sha256').update(JSON.stringify(entry)).digest('hex');
    await tx.auditLog.create({
      data: {
        actorId: null,
        actorLabel: 'system:cli',
        action: 'staff_role.assign',
        targetType: 'user',
        targetId: user.id,
        reason: 'Provisioned via CLI',
        after: { role: SUPER_ADMIN_ROLE_NAME },
        prevHash,
        hash,
        createdAt,
      },
    });
    await tx.securityEvent.create({
      data: {
        type: 'ROLE_CHANGED',
        userId: user.id,
        metadata: { granted: SUPER_ADMIN_ROLE_NAME, by: 'cli' },
      },
    });
  });

  console.log(`\n✔ ${email} is now a super administrator.`);
  if (!user.twoFactorEnabled) {
    console.log('Next step: sign in and enable two-factor authentication in Settings → Security.');
    console.log('Administrator pages stay locked until two-factor authentication is enabled.');
  }
} catch (error) {
  console.error(`✖ ${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
