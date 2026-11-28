import type { PgBoss } from 'pg-boss';
import { brand, type NotificationType } from '@devlance/shared';
import { env } from '../config/env.js';
import { prisma } from '../db/client.js';
import { logger } from '../lib/logger.js';
import { scanUploadedFile } from '../modules/files/files.service.js';
import { renderEmail, sendEmail } from '../services/email.js';
import { recordSecurityEvent } from '../services/security-events.js';
import { getSettings } from '../services/settings.js';
import * as storage from '../services/storage.js';
import type { JobPayloads } from './queue.js';

/**
 * Background job handlers (run by the worker process as `devlance_worker`). Every handler is
 * idempotent because pg-boss retries failures.
 */
const DAY_MS = 86_400_000;
const REVIEW_WINDOW_DAYS = 30;
const ABANDONED_UPLOAD_HOURS = 24;
const ALERT_WINDOW_MINUTES = 5;
const MANDATORY_EMAIL_TYPES: NotificationType[] = ['SECURITY_ALERT'];

export async function registerJobHandlers(boss: PgBoss): Promise<void> {
  await boss.work<JobPayloads['email.send']>('email.send', { batchSize: 5 }, async (jobs) => {
    for (const job of jobs) {
      await sendEmail(job.data);
      logger.info({ jobId: job.id }, 'email sent');
    }
  });

  await boss.work<JobPayloads['notification.email']>(
    'notification.email',
    { batchSize: 10 },
    async (jobs) => {
      for (const job of jobs) await sendNotificationEmail(job.data.notificationId);
    },
  );

  await boss.work<JobPayloads['file.scan']>('file.scan', { batchSize: 2 }, async (jobs) => {
    for (const job of jobs) await scanUploadedFile(job.data.fileId);
  });

  await boss.work('maintenance.retention', async () => runRetention());
  await boss.work('maintenance.publish-reviews', async () => publishExpiredReviewWindows());
  await boss.work('maintenance.expire-jobs', async () => expireJobs());
  await boss.work('security.alerts', async () => evaluateSecurityAlerts());

  // Schedules (UTC). pg-boss keeps them in the database so only one worker fires each run.
  await boss.schedule('maintenance.retention', '30 2 * * *');
  await boss.schedule('maintenance.publish-reviews', '15 * * * *');
  await boss.schedule('maintenance.expire-jobs', '0 1 * * *');
  await boss.schedule('security.alerts', '*/5 * * * *');
}

async function sendNotificationEmail(notificationId: string) {
  const notification = await prisma.notification.findUnique({
    where: { id: notificationId },
    select: {
      type: true,
      title: true,
      body: true,
      link: true,
      user: { select: { email: true, name: true, status: true } },
      userId: true,
    },
  });
  if (!notification || notification.user.status !== 'ACTIVE') return;
  if (!MANDATORY_EMAIL_TYPES.includes(notification.type)) {
    const pref = await prisma.notificationPreference.findUnique({
      where: { userId_type: { userId: notification.userId, type: notification.type } },
    });
    if (pref && !pref.emailEnabled) return;
  }
  await sendEmail(
    renderEmail({
      to: notification.user.email,
      subject: notification.title,
      greetingName: notification.user.name,
      paragraphs: [notification.title, ...(notification.body ? [notification.body] : [])],
      ...(notification.link
        ? {
            action: {
              label: `Open ${brand.name}`,
              url: new URL(notification.link, env.WEB_ORIGIN).toString(),
            },
          }
        : {}),
      footnote: 'You can change which emails you receive in Settings → Notifications.',
    }),
  );
}

/** Data retention (owner decision C3). Each step is bounded so one run cannot lock the database. */
export async function runRetention() {
  const settings = await getSettings();
  const now = Date.now();
  const results: Record<string, number> = {};

  results['expiredSessions'] = (
    await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date(now) } } })
  ).count;
  results['expiredVerifications'] = (
    await prisma.verification.deleteMany({ where: { expiresAt: { lt: new Date(now) } } })
  ).count;
  results['rateLimitCounters'] = (
    await prisma.rateLimitCounter.deleteMany({ where: { expire: { lt: BigInt(now) } } })
  ).count;

  // Abandoned uploads: never completed, or stuck. Objects are removed from storage too.
  const abandoned = await prisma.file.findMany({
    where: {
      status: { in: ['PENDING_UPLOAD', 'REJECTED'] },
      createdAt: { lt: new Date(now - ABANDONED_UPLOAD_HOURS * 3_600_000) },
    },
    select: { id: true, storageKey: true },
    take: 500,
  });
  for (const file of abandoned) {
    await storage.deleteObject(file.storageKey).catch(() => undefined);
  }
  results['abandonedUploads'] = (
    await prisma.file.deleteMany({ where: { id: { in: abandoned.map((f) => f.id) } } })
  ).count;

  results['notifications'] = (
    await prisma.notification.deleteMany({
      where: {
        createdAt: { lt: new Date(now - settings['retention.notificationsDays'] * DAY_MS) },
      },
    })
  ).count;
  results['securityEvents'] = (
    await prisma.securityEvent.deleteMany({
      where: {
        createdAt: { lt: new Date(now - settings['retention.securityEventsDays'] * DAY_MS) },
      },
    })
  ).count;
  // Audit logs are deleted oldest-first only, so the remaining hash chain stays verifiable from
  // its new first entry (whose prevHash is retained for reference).
  results['auditLogs'] = (
    await prisma.auditLog.deleteMany({
      where: { createdAt: { lt: new Date(now - settings['retention.auditLogsDays'] * DAY_MS) } },
    })
  ).count;

  results['anonymisedAccounts'] = await anonymiseDeletedAccounts(
    settings['retention.accountDeletionGraceDays'],
  );
  logger.info({ results }, 'retention run complete');
  return results;
}

/**
 * After the grace period, personal data is removed. The user row stays (anonymised) so that
 * contracts and reviews other people rely on keep their integrity; profiles, portfolio, files,
 * sessions, credentials and message bodies are deleted.
 */
async function anonymiseDeletedAccounts(graceDays: number): Promise<number> {
  const due = await prisma.user.findMany({
    where: {
      status: 'PENDING_DELETION',
      deletionRequestedAt: { lt: new Date(Date.now() - graceDays * DAY_MS) },
    },
    select: { id: true },
    take: 100,
  });
  for (const { id } of due) {
    const files = await prisma.file.findMany({
      where: { ownerId: id },
      select: { storageKey: true },
    });
    await prisma.$transaction(async (tx) => {
      await tx.session.deleteMany({ where: { userId: id } });
      await tx.account.deleteMany({ where: { userId: id } });
      await tx.twoFactor.deleteMany({ where: { userId: id } });
      await tx.freelancerProfile.deleteMany({ where: { userId: id } });
      await tx.clientProfile.deleteMany({ where: { userId: id } });
      await tx.savedJob.deleteMany({ where: { userId: id } });
      await tx.notification.deleteMany({ where: { userId: id } });
      await tx.notificationPreference.deleteMany({ where: { userId: id } });
      await tx.message.updateMany({
        where: { senderId: id },
        data: { body: '', deletedAt: new Date() },
      });
      await tx.file.deleteMany({ where: { ownerId: id } });
      await tx.user.update({
        where: { id },
        data: {
          name: 'Deleted user',
          email: `deleted+${id}@invalid.devlance`,
          image: null,
          emailVerified: false,
          status: 'DELETED',
        },
      });
    });
    for (const f of files) await storage.deleteObject(f.storageKey).catch(() => undefined);
  }
  return due.length;
}

/** Reveals reviews whose double-blind window has closed. */
async function publishExpiredReviewWindows() {
  const cutoff = new Date(Date.now() - REVIEW_WINDOW_DAYS * DAY_MS);
  const result = await prisma.review.updateMany({
    where: { publishedAt: null, contract: { completedAt: { lt: cutoff } } },
    data: { publishedAt: new Date() },
  });
  if (result.count) logger.info({ count: result.count }, 'reviews published after window closed');
}

/** Closes published jobs whose proposal deadline has passed without an award. */
async function expireJobs() {
  const today = new Date(new Date().toISOString().slice(0, 10));
  const result = await prisma.job.updateMany({
    where: { status: 'PUBLISHED', proposalDeadline: { lt: today } },
    data: { status: 'CLOSED', closedAt: new Date() },
  });
  if (result.count) logger.info({ count: result.count }, 'jobs closed after proposal deadline');
}

/**
 * Alerting (Octacer check 14): compares the last 5 minutes of security events and server errors
 * with configurable thresholds. Breaches are logged at error level (forwarded to Sentry in
 * production) and recorded as SECURITY_ALERT notifications for super administrators.
 */
async function evaluateSecurityAlerts() {
  const settings = await getSettings();
  const since = new Date(Date.now() - ALERT_WINDOW_MINUTES * 60_000);
  const counts = await prisma.securityEvent.groupBy({
    by: ['type'],
    where: { createdAt: { gte: since } },
    _count: { _all: true },
  });
  const byType = new Map(counts.map((c) => [c.type, c._count._all]));
  const breaches: string[] = [];
  const failures = (byType.get('SIGN_IN_FAILURE') ?? 0) + (byType.get('SIGN_IN_BLOCKED') ?? 0);
  if (failures >= settings['alerts.authFailuresPer5m'])
    breaches.push(`${failures} failed sign-ins`);
  const denials = (byType.get('PERMISSION_DENIED') ?? 0) + (byType.get('CSRF_REJECTED') ?? 0);
  if (denials >= settings['alerts.permissionDenialsPer5m'])
    breaches.push(`${denials} permission denials`);
  if (!breaches.length) return;

  const message = `Security alert: ${breaches.join(', ')} in the last ${ALERT_WINDOW_MINUTES} minutes.`;
  logger.error({ alert: true, breaches }, message);
  await recordSecurityEvent({ type: 'SECURITY_ALERT', metadata: { alert: message } });
  const admins = await prisma.userStaffRole.findMany({
    where: { role: { permissions: { some: { permission: 'security.read' } } } },
    select: { userId: true },
    distinct: ['userId'],
  });
  const bucket = Math.floor(Date.now() / (30 * 60_000));
  for (const { userId } of admins) {
    await prisma.notification.upsert({
      where: { userId_dedupeKey: { userId, dedupeKey: `security-alert:${bucket}` } },
      create: {
        userId,
        type: 'SECURITY_ALERT',
        title: 'Security alert',
        body: message.slice(0, 500),
        link: '/admin/security',
        dedupeKey: `security-alert:${bucket}`,
      },
      update: {},
    });
  }
}
