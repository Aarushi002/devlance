import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env.js';

/**
 * Private object storage (Cloudflare R2 in production, SeaweedFS locally). Buckets are private:
 * the browser only ever receives short-lived presigned URLs issued after an authorization check.
 */
const UPLOAD_URL_TTL_SECONDS = 5 * 60;
export const DOWNLOAD_URL_TTL_SECONDS = 60;

const internal = new S3Client({
  endpoint: env.S3_ENDPOINT,
  region: env.S3_REGION,
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
  credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  // Presigned browser uploads cannot carry SDK-computed checksums (also required for R2).
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
});

/** Presigned URLs must be signed for the host the browser will use. */
const publicSigner = new S3Client({
  endpoint: env.S3_PUBLIC_ENDPOINT ?? env.S3_ENDPOINT,
  region: env.S3_REGION,
  forcePathStyle: env.S3_FORCE_PATH_STYLE,
  credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  // Presigned browser uploads cannot carry SDK-computed checksums (also required for R2).
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
});

export async function presignUpload(
  key: string,
  contentType: string,
  sizeBytes: number,
): Promise<string> {
  return getSignedUrl(
    publicSigner,
    new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: key,
      ContentType: contentType,
      ContentLength: sizeBytes,
    }),
    {
      expiresIn: UPLOAD_URL_TTL_SECONDS,
      signableHeaders: new Set(['content-type', 'content-length']),
    },
  );
}

export async function presignDownload(
  key: string,
  options: { fileName: string; contentType: string; inline: boolean },
): Promise<string> {
  const disposition = `${options.inline ? 'inline' : 'attachment'}; filename="${asciiFallback(options.fileName)}"; filename*=UTF-8''${encodeURIComponent(options.fileName)}`;
  return getSignedUrl(
    publicSigner,
    new GetObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: key,
      ResponseContentDisposition: disposition,
      ResponseContentType: options.contentType,
      ResponseCacheControl: 'private, max-age=60',
    }),
    { expiresIn: DOWNLOAD_URL_TTL_SECONDS },
  );
}

export async function headObject(key: string): Promise<{ size: number } | null> {
  try {
    const head = await internal.send(new HeadObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
    return { size: Number(head.ContentLength ?? 0) };
  } catch {
    return null;
  }
}

export async function getObjectBytes(key: string, maxBytes: number): Promise<Buffer> {
  const result = await internal.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of result.Body as AsyncIterable<Uint8Array>) {
    total += chunk.length;
    if (total > maxBytes) throw new Error('object larger than allowed');
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export async function copyObject(from: string, to: string): Promise<void> {
  await internal.send(
    new CopyObjectCommand({
      Bucket: env.S3_BUCKET,
      CopySource: `${env.S3_BUCKET}/${from}`,
      Key: to,
    }),
  );
}

export async function deleteObject(key: string): Promise<void> {
  await internal.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
}

export async function putObject(key: string, body: Buffer, contentType: string): Promise<void> {
  await internal.send(
    new PutObjectCommand({ Bucket: env.S3_BUCKET, Key: key, Body: body, ContentType: contentType }),
  );
}

/** ASCII-only fallback for the legacy `filename=` parameter; quotes and control chars removed. */
function asciiFallback(name: string): string {
  return (
    name
      .replace(/[^\x20-\x7E]/g, '_')
      .replace(/["\\]/g, '_')
      .slice(0, 150) || 'download'
  );
}

export { internal as s3Client };
