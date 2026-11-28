/**
 * Creates the private bucket and its CORS rule (browser uploads via presigned PUT from the web
 * origin only). Idempotent. Used for local SeaweedFS and documented for Cloudflare R2, where the
 * same CORS rule is configured in the dashboard.
 *
 *   npm run storage:setup -w @devlance/api
 */
import { CreateBucketCommand, HeadBucketCommand, PutBucketCorsCommand } from '@aws-sdk/client-s3';
import { env } from '../config/env.js';
import { s3Client } from '../services/storage.js';

try {
  await s3Client.send(new HeadBucketCommand({ Bucket: env.S3_BUCKET }));
  console.log(`bucket exists: ${env.S3_BUCKET}`);
} catch {
  await s3Client.send(new CreateBucketCommand({ Bucket: env.S3_BUCKET }));
  console.log(`bucket created: ${env.S3_BUCKET}`);
}

try {
  await s3Client.send(
    new PutBucketCorsCommand({
      Bucket: env.S3_BUCKET,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: [env.WEB_ORIGIN],
            AllowedMethods: ['PUT', 'GET'],
            AllowedHeaders: ['content-type'],
            MaxAgeSeconds: 600,
          },
        ],
      },
    }),
  );
  console.log(`CORS restricted to ${env.WEB_ORIGIN}`);
} catch (error) {
  console.warn(
    `Could not apply CORS (${(error as Error).name}). Configure it in the storage provider dashboard.`,
  );
}
