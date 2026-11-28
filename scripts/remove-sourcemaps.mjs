#!/usr/bin/env node
/** Deletes source maps from a build directory so they are never deployed publicly. */
import { readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? 'build';
let removed = 0;
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (name.endsWith('.map')) {
      rmSync(path);
      removed += 1;
    }
  }
}
walk(root);
console.log(`Removed ${removed} source map(s) from ${root}.`);
