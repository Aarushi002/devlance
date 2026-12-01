#!/usr/bin/env node
// Adds a per-page Content-Security-Policy <meta> that allows exactly the inline scripts React
// Router writes into each prerendered HTML file (hydration context, route manifest, module
// bootstrap), identified by their SHA-256 hashes. No other inline script can run.
//
// The HTTP header (vercel.json) keeps every other directive and allows inline scripts only so that
// this stricter per-page policy can take over: browsers enforce both policies, so the effective
// script rule is "same origin plus these exact hashes".
//
//   node scripts/add-csp-hashes.mjs apps/web/build/client
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2];
if (!root) {
  console.error('usage: node scripts/add-csp-hashes.mjs <build/client directory>');
  process.exit(1);
}

// Script types the browser does not execute (data blocks) need no hash.
const DATA_TYPES = /type\s*=\s*["']?(application\/(ld\+)?json|importmap-off)["']?/i;
const INLINE_SCRIPT = /<script(?![^>]*\bsrc\s*=)([^>]*)>([\s\S]*?)<\/script>/gi;

function htmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return htmlFiles(path);
    return name.endsWith('.html') ? [path] : [];
  });
}

let pages = 0;
let scripts = 0;
for (const file of htmlFiles(root)) {
  let html = readFileSync(file, 'utf8');
  if (html.includes('http-equiv="Content-Security-Policy"')) {
    throw new Error(`${file} already has a CSP meta tag`);
  }
  const hashes = new Set();
  for (const [, attributes, body] of html.matchAll(INLINE_SCRIPT)) {
    if (DATA_TYPES.test(attributes) || body.trim() === '') continue;
    hashes.add(`'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`);
  }
  const policy =
    ["script-src 'self'", ...hashes].join(' ') + "; object-src 'none'; base-uri 'self'";
  const meta = `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
  // The policy must be parsed before any script, so it goes first in <head>.
  const updated = html.replace(/<head([^>]*)>/i, (tag) => `${tag}${meta}`);
  if (updated === html) throw new Error(`${file} has no <head>`);
  writeFileSync(file, updated);
  pages += 1;
  scripts += hashes.size;
}
console.log(`CSP hashes added: ${scripts} inline script(s) across ${pages} page(s).`);
