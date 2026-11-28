import { execSync } from 'node:child_process';
import { CreateBucketCommand, HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';

/**
 * Prepares the dedicated test database: applies all migrations (same SQL as production, so RLS,
 * grants and constraints are exercised for real), installs the job queue and resets data.
 */
export default async function setup() {
  const env = { ...process.env };
  const cwd = new URL('../../', import.meta.url);
  execSync('npx prisma migrate deploy', { cwd, env, stdio: 'pipe' });
  execSync('npx tsx --conditions=development src/cli/setup-queue.ts', { cwd, env, stdio: 'pipe' });

  const s3 = new S3Client({
    endpoint: env['S3_ENDPOINT'],
    region: 'auto',
    forcePathStyle: true,
    credentials: {
      accessKeyId: env['S3_ACCESS_KEY_ID'] ?? '',
      secretAccessKey: env['S3_SECRET_ACCESS_KEY'] ?? '',
    },
  });
  try {
    await s3.send(new HeadBucketCommand({ Bucket: env['S3_BUCKET'] }));
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: env['S3_BUCKET'] }));
  }
}
