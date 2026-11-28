import { createHash } from 'node:crypto';
import { type Prisma, prisma, type Tx } from '../db/client.js';

export interface AuditEntry {
  actorId: string | null;
  actorLabel: string;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  reason?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  ip?: string | null;
  requestId?: string | null;
}

/** Keys whose values must never be written to the audit trail. */
const SENSITIVE_KEYS = /password|token|secret|backup|hash/i;

function redact(value: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!value) return null;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, SENSITIVE_KEYS.test(k) ? '[redacted]' : v]),
  );
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => (typeof v === 'bigint' ? v.toString() : v));
}

/**
 * Appends an entry to the tamper-evident audit log. Each row stores the SHA-256 of the previous
 * row's hash plus its own content, so any later modification or deletion breaks the chain
 * (verified by scripts/verify-audit-chain). A transaction-scoped advisory lock serialises
 * writers so the chain is linear. The API role can only INSERT/SELECT this table.
 */
export async function writeAudit(entry: AuditEntry, tx?: Tx): Promise<void> {
  const run = async (client: Tx) => {
    await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('audit_logs_chain'))`;
    const last = await client.auditLog.findFirst({
      orderBy: { seq: 'desc' },
      select: { hash: true },
    });
    const prevHash = last?.hash ?? null;
    const before = redact(entry.before);
    const after = redact(entry.after);
    const createdAt = new Date();
    const payload = canonical({
      prevHash,
      actorId: entry.actorId,
      actorLabel: entry.actorLabel,
      action: entry.action,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      reason: entry.reason ?? null,
      before,
      after,
      createdAt: createdAt.toISOString(),
    });
    const hash = createHash('sha256').update(payload).digest('hex');
    await client.auditLog.create({
      data: {
        actorId: entry.actorId,
        actorLabel: entry.actorLabel,
        action: entry.action,
        targetType: entry.targetType ?? null,
        targetId: entry.targetId ?? null,
        reason: entry.reason ?? null,
        before: before ? (before as Prisma.InputJsonValue) : undefined,
        after: after ? (after as Prisma.InputJsonValue) : undefined,
        ip: entry.ip ?? null,
        requestId: entry.requestId ?? null,
        prevHash,
        hash,
        createdAt,
      },
    });
  };
  if (tx) return run(tx);
  await prisma.$transaction(run);
}

/** Recomputes the chain; returns the id of the first broken row, or null if intact. */
export async function verifyAuditChain(): Promise<{ checked: number; brokenAt: string | null }> {
  const rows = await prisma.auditLog.findMany({ orderBy: { seq: 'asc' } });
  let prev: string | null = null;
  for (const row of rows) {
    const payload = canonical({
      prevHash: row.prevHash,
      actorId: row.actorId,
      actorLabel: row.actorLabel,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      reason: row.reason,
      before: row.before ?? null,
      after: row.after ?? null,
      createdAt: row.createdAt.toISOString(),
    });
    const expected = createHash('sha256').update(payload).digest('hex');
    if (row.prevHash !== prev || row.hash !== expected)
      return { checked: rows.length, brokenAt: row.id };
    prev = row.hash;
  }
  return { checked: rows.length, brokenAt: null };
}
