#!/usr/bin/env node
/**
 * Octacer check 6: secret scan with Gitleaks (Docker). Scans the full git history on all branches
 * when the repository has commits, otherwise the working tree. Exits non-zero on findings.
 *
 *   npm run security:secrets
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const repo = resolve('.');
let hasCommits;
try {
  execFileSync('git', ['rev-parse', '--verify', 'HEAD'], { stdio: 'ignore' });
  hasCommits = true;
} catch {
  hasCommits = false;
}
const mode = hasCommits ? ['git', '/repo', '--log-opts=--all'] : ['dir', '/repo'];
const result = spawnSync(
  'docker',
  [
    'run',
    '--rm',
    '-v',
    `${repo}:/repo`,
    'zricethezav/gitleaks:latest',
    ...mode,
    '--config',
    '/repo/.gitleaks.toml',
    '--redact',
    '--no-banner',
  ],
  { stdio: 'inherit', env: { ...process.env, MSYS_NO_PATHCONV: '1' } },
);
process.exit(result.status ?? 1);
