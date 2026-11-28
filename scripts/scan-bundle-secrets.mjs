#!/usr/bin/env node
/**
 * Octacer check 5: scan the built frontend (JavaScript, HTML, CSS and source maps) for anything
 * that looks like a secret. Exits non-zero on any finding so the build and CI fail.
 *
 *   node scripts/scan-bundle-secrets.mjs apps/web/build
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.argv[2] ?? 'apps/web/build';

/** Patterns from the Octacer checklist plus common provider key formats. */
const PATTERNS = [
  ['service_role key', /service_role/i],
  ['Stripe-style secret key', /\bsk_(live|test)_[0-9a-zA-Z]{10,}/],
  [
    'generic secret assignment',
    /["']?(client_?secret|api_?secret|secret_?key|auth_?secret)["']?\s*[:=]\s*["'][^"']{8,}["']/i,
  ],
  // Library code may mention the variable NAME; only an assigned value is a leak.
  ['BETTER_AUTH_SECRET value', /BETTER_AUTH_SECRET\s*[:=]\s*["'`][^"'`]{16,}/],
  ['database connection string', /postgres(ql)?:\/\/[^\s"'`]+:[^\s"'`]+@/i],
  ['S3/R2 secret access key name', /S3_SECRET_ACCESS_KEY|aws_secret_access_key/i],
  ['AWS access key id', /\bAKIA[0-9A-Z]{16}\b/],
  ['Resend API key', /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{8,}/],
  ['Google OAuth client secret', /GOCSPX-[A-Za-z0-9_-]{10,}/],
  ['private key block', /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ['JWT', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['Sentry auth token', /sntrys_[A-Za-z0-9_]{20,}/],
  ['local dev credential', /local_(app|worker|migrator|superuser)_change_me|local_dev_secret_key/],
];

const LINE_BREAK = /\r?\n/;
const SECRET_LINE = /^([A-Z0-9_]*(SECRET|PASSWORD|KEY|TOKEN|DATABASE_URL)[A-Z0-9_]*)=(.+)$/;
const unquote = (v) => v.trim().replace(/^"|"$/g, '');

/**
 * Strongest check: search for the literal VALUES of server secrets available on this machine
 * (local .env files) or provided via SECRET_VALUES_FILE in CI. Values are never printed.
 */
function secretValues() {
  const files = ['apps/api/.env', process.env.SECRET_VALUES_FILE].filter(Boolean);
  const values = [];
  for (const file of files) {
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const line of text.split(LINE_BREAK)) {
      const m = line.match(SECRET_LINE);
      if (m && unquote(m[3]).length >= 12) values.push([m[1], unquote(m[3])]);
    }
  }
  return values;
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (/\.(js|mjs|html|css|map|json|txt)$/.test(name)) yield path;
  }
}

const VALUES = secretValues();
let findings = 0;
let scanned = 0;
for (const file of walk(root)) {
  scanned += 1;
  const text = readFileSync(file, 'utf8');
  for (const [name, value] of VALUES) {
    if (text.includes(value)) {
      findings += 1;
      console.error(`✖ value of ${name} found in ${relative(process.cwd(), file)}`);
    }
  }
  for (const [label, pattern] of PATTERNS) {
    const match = text.match(pattern);
    if (match) {
      findings += 1;
      const index = match.index ?? 0;
      console.error(
        `✖ ${label} in ${relative(process.cwd(), file)} near: ${text.slice(Math.max(0, index - 20), index + 40).replace(/\s+/g, ' ')}`,
      );
    }
  }
}
console.log(
  `Scanned ${scanned} files in ${root} (${PATTERNS.length} patterns, ${VALUES.length} known secret values).`,
);
if (findings) {
  console.error(
    `${findings} potential secret(s) found. Treat any real one as compromised and rotate it.`,
  );
  process.exit(1);
}
console.log('No secrets found in the frontend build.');
