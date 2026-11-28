import { defineConfig } from 'vitest/config';

/**
 * Integration tests run against a dedicated local database (`devlance_test`) created by
 * docker-compose. Values below are LOCAL placeholders matching docker-compose.yml; CI provides
 * its own through environment variables. Tests never touch the development database.
 */
const local = (key: string, fallback: string) => process.env[key] ?? fallback;

const testEnv: Record<string, string> = {
  NODE_ENV: 'test',
  LOG_LEVEL: local('TEST_LOG_LEVEL', 'silent'),
  API_PUBLIC_URL: 'http://localhost:5173',
  WEB_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: local(
    'TEST_DATABASE_URL',
    'postgresql://devlance_app:local_app_change_me@localhost:5432/devlance_test',
  ),
  WORKER_DATABASE_URL: local(
    'TEST_WORKER_DATABASE_URL',
    'postgresql://devlance_worker:local_worker_change_me@localhost:5432/devlance_test',
  ),
  MIGRATION_DATABASE_URL: local(
    'TEST_MIGRATION_DATABASE_URL',
    'postgresql://devlance_migrator:local_migrator_change_me@localhost:5432/devlance_test',
  ),
  BETTER_AUTH_SECRET: 'test-only-secret-value-at-least-32-characters-long', // nosemgrep: ajinabraham.njsscan.generic.hardcoded_secrets.node_secret -- throwaway value for the isolated test database
  S3_ENDPOINT: local('S3_ENDPOINT', 'http://localhost:8333'),
  S3_REGION: 'auto',
  S3_BUCKET: 'devlance-test-files',
  S3_ACCESS_KEY_ID: local('S3_ACCESS_KEY_ID', 'local_dev_access_key'),
  S3_SECRET_ACCESS_KEY: local('S3_SECRET_ACCESS_KEY', 'local_dev_secret_key_not_for_production'), // nosemgrep: ajinabraham.njsscan.generic.hardcoded_secrets.node_secret -- local SeaweedFS placeholder, not a real credential
  S3_FORCE_PATH_STYLE: 'true',
  EMAIL_TRANSPORT: 'log',
  EMAIL_FROM: 'DevLance Test <no-reply@devlance.test>',
  CLAMAV_HOST: local('CLAMAV_HOST', 'localhost'),
  CLAMAV_PORT: local('CLAMAV_PORT', '3310'),
};

// Global setup runs in the main process, so the test environment is applied there as well.
Object.assign(process.env, testEnv);

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/setup/global-setup.ts'],
    setupFiles: ['tests/setup/per-file.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
    env: testEnv,
  },
  resolve: { conditions: ['development'] },
});
