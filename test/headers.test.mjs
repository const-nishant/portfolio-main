// lib/headers.mjs and the generated dist/_headers: one source, so the static assets and the Worker agree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { HASHED_PATHS, IMMUTABLE, baseHeaders, headersFile, pageHeaders } from '../lib/headers.mjs';
import { raw, root } from './helpers.mjs';

const MAIL = raw.contact.find((c) => c.k === 'mail').v;
const META = { hire: MAIL, csp: "default-src 'none'" };

// A small parser for the _headers format: a pattern line, then indented "Name: value" lines.
function parse(text) {
  const rules = [];
  for (const line of text.split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    if (/^\s/.test(line)) { const i = line.indexOf(':'); rules.at(-1).headers[line.slice(0, i).trim()] = line.slice(i + 1).trim(); } else rules.push({ pattern: line.trim(), headers: {} });
  }
  return rules;
}

test('baseHeaders: the five security headers; HSTS only over HTTPS', () => {
  assert.deepEqual(Object.keys(baseHeaders(META)), ['X-Hire-Me', 'Strict-Transport-Security', 'X-Content-Type-Options', 'Referrer-Policy', 'Permissions-Policy']);
  assert.ok(!('Strict-Transport-Security' in baseHeaders(META, { secure: false })));
  assert.equal(baseHeaders(META)['Strict-Transport-Security'], 'max-age=31536000; includeSubDomains');
});

test('_headers: base headers on everything, immutable on hashed paths only, CSP and no-cache on the page only', () => {
  const rules = Object.fromEntries(parse(headersFile(META)).map((r) => [r.pattern, r.headers]));
  assert.deepEqual(rules['/*'], baseHeaders(META));
  for (const p of HASHED_PATHS) assert.deepEqual(rules[p], { 'Cache-Control': IMMUTABLE });
  assert.deepEqual(rules['/'], pageHeaders(META));
  assert.deepEqual(Object.keys(rules).sort(), ['/', '/*', ...HASHED_PATHS].sort());
  assert.ok(!('Cache-Control' in rules['/*']), 'no rule of /* may add a Cache-Control that joins with the others');
});

test('_headers stays inside Cloudflare limits and refuses what it cannot carry', () => {
  assert.ok(headersFile(META).split('\n').length < 100);
  assert.throws(() => headersFile({ hire: MAIL, csp: 'x'.repeat(2100) }), /2000/);
});

test('the real build: dist/_headers equals what lib/headers.mjs produces for build-meta/meta.json', { skip: !fs.existsSync(path.join(root, 'dist', '_headers')) || !fs.existsSync(path.join(root, 'build-meta', 'meta.json')) }, () => {
  const meta = JSON.parse(fs.readFileSync(path.join(root, 'build-meta', 'meta.json'), 'utf8'));
  assert.equal(meta.hire, MAIL);
  assert.equal(fs.readFileSync(path.join(root, 'dist', '_headers'), 'utf8'), headersFile(meta));
  assert.match(meta.csp, /^default-src 'none'; script-src 'self' 'sha256-/);
});

test('the real build: the content bundle the Worker reads is the validated content', { skip: !fs.existsSync(path.join(root, 'build-meta', 'content.json')) }, () => {
  const content = JSON.parse(fs.readFileSync(path.join(root, 'build-meta', 'content.json'), 'utf8'));
  assert.deepEqual(content.contact, raw.contact);
  assert.equal(content.projects.length, raw.projects.length);
});
