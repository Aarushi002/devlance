#!/usr/bin/env node
// Applies the browser-upload CORS rule to a Backblaze B2 bucket. Run it yourself: it reads the key
// ID and key without echoing them (raw terminal mode) and keeps nothing on disk.
//
//   node scripts/set-storage-cors.mjs <bucket> <web-origin>
//   node scripts/set-storage-cors.mjs devlance-files-a8327249 https://devlance-nu.vercel.app
//
// B2's web UI only offers download-sharing presets, a bucket-restricted application key cannot
// change bucket settings, and the master application key is not accepted by B2's S3-compatible
// API. So this uses B2's native API (b2_update_bucket) with the master application key.
import { stdin, stdout } from 'node:process';

const [bucketName, origin] = process.argv.slice(2);
if (!bucketName || !origin) {
  console.error('usage: node scripts/set-storage-cors.mjs <bucket> <web-origin>');
  process.exit(1);
}
const webOrigin = origin.replace(/\/$/, '');
if (new URL(webOrigin).origin !== webOrigin) {
  console.error('web-origin must be scheme://host with no path');
  process.exit(1);
}
if (!stdin.isTTY) {
  console.error('Run this in an interactive terminal so input can be hidden.');
  process.exit(1);
}

/** Reads one line with echo off. Pasted text arrives in one chunk and is never written back. */
function askHidden(question) {
  return new Promise((resolve) => {
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    let value = '';
    const onData = (chunk) => {
      for (const ch of chunk.toString('utf8')) {
        if (ch === '\u0003') {
          stdin.setRawMode(false);
          stdout.write('\n');
          process.exit(130);
        } else if (ch === '\r' || ch === '\n') {
          stdin.off('data', onData);
          stdin.setRawMode(false);
          stdin.pause();
          stdout.write(` [${value.length} characters received]\n`);
          resolve(value.trim());
          return;
        } else if (ch === '\u007f' || ch === '\b') {
          value = value.slice(0, -1);
        } else if (ch >= ' ') {
          value += ch;
        }
      }
    };
    stdin.on('data', onData);
  });
}

async function b2(url, init) {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${body.code ?? ''} ${body.message ?? ''}`.trim());
  return body;
}

const keyId = await askHidden('Master keyID (hidden): ');
const key = await askHidden('Master applicationKey (hidden): ');

let auth;
try {
  auth = await b2('https://api.backblazeb2.com/b2api/v3/b2_authorize_account', {
    headers: { authorization: `Basic ${Buffer.from(`${keyId}:${key}`).toString('base64')}` },
  });
} catch (error) {
  console.error(
    `Sign-in to Backblaze failed (${error.message}). Check that both values come from the same ` +
      'master key: the keyID shown on the Application Keys page and the applicationKey shown ' +
      'once when it was generated.',
  );
  process.exit(1);
}
const api = auth.apiInfo.storageApi;
const headers = { authorization: auth.authorizationToken, 'content-type': 'application/json' };

const { buckets } = await b2(`${api.apiUrl}/b2api/v3/b2_list_buckets`, {
  method: 'POST',
  headers,
  body: JSON.stringify({ accountId: auth.accountId, bucketName }),
});
if (buckets.length !== 1) throw new Error(`bucket ${bucketName} not found for this key`);

const updated = await b2(`${api.apiUrl}/b2api/v3/b2_update_bucket`, {
  method: 'POST',
  headers,
  body: JSON.stringify({
    accountId: auth.accountId,
    bucketId: buckets[0].bucketId,
    corsRules: [
      {
        corsRuleName: 'devlanceBrowserUploads',
        allowedOrigins: [webOrigin],
        allowedOperations: ['s3_put', 's3_get', 's3_head'],
        allowedHeaders: ['content-type'],
        exposeHeaders: [],
        maxAgeSeconds: 600,
      },
    ],
  }),
});
console.log('CORS now:', JSON.stringify(updated.corsRules));
