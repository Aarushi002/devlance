// Neon infrastructure for the free hosting setup (owner decision 2026-11-28).
//
// The DevLance API (Express + Socket.IO) and its job worker run as one Neon Function, next to the
// database. Build first, then deploy with the gitignored secrets file:
//
//   npm run build:neon -w @devlance/api
//   neon deploy --env .env.neon-function
//
// Database URLs: Neon injects DATABASE_URL for its owner role, which can bypass row-level
// security. The function never uses it; it receives the restricted devlance_app and
// devlance_worker URLs as DEVLANCE_* secrets (see apps/api/src/neon-function.ts).
import { defineConfig } from '@neon/config/v1';

const secret = (name: string) => ({ value: process.env[name], required: true as const });

export default defineConfig({
  functions: {
    api: {
      name: 'DevLance API',
      source: './apps/api/dist/neon-fn',
      bundler: 'none',
      env: {
        NODE_ENV: 'production',
        LOG_LEVEL: 'info',
        FILE_SCANNING: 'disabled',
        DATABASE_POOL_MAX: '5',
        // Browser -> Vercel rewrite -> Neon Functions proxy -> loopback adapter. Verify req.ip.
        TRUST_PROXY_HOPS: process.env['TRUST_PROXY_HOPS'] ?? '3',
        EMAIL_TRANSPORT: 'relay',
        S3_FORCE_PATH_STYLE: 'true',
        API_PUBLIC_URL: secret('API_PUBLIC_URL'),
        WEB_ORIGIN: secret('WEB_ORIGIN'),
        DEVLANCE_DATABASE_URL: secret('DEVLANCE_DATABASE_URL'),
        DEVLANCE_WORKER_DATABASE_URL: secret('DEVLANCE_WORKER_DATABASE_URL'),
        BETTER_AUTH_SECRET: secret('BETTER_AUTH_SECRET'),
        S3_ENDPOINT: secret('S3_ENDPOINT'),
        S3_REGION: secret('S3_REGION'),
        S3_BUCKET: secret('S3_BUCKET'),
        S3_ACCESS_KEY_ID: secret('S3_ACCESS_KEY_ID'),
        S3_SECRET_ACCESS_KEY: secret('S3_SECRET_ACCESS_KEY'),
        MAIL_RELAY_URL: secret('MAIL_RELAY_URL'),
        MAIL_RELAY_SECRET: secret('MAIL_RELAY_SECRET'),
        EMAIL_FROM: secret('EMAIL_FROM'),
      },
    },
  },
  triggers: {
    // Wakes the function every 10 minutes so queued emails and maintenance jobs run even when
    // nobody is browsing. The handler checks Neon's trigger headers (neon-function.ts).
    wake: {
      type: 'schedule',
      function: 'api',
      cron: '*/10 * * * *',
      functionPath: '/__neon/trigger',
    },
  },
});
