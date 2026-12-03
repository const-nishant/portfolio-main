// wrangler.jsonc: the Worker runs for exactly the paths whose answer depends on the client, and nothing
// about the account is written in the repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { WORKER_PATHS } from '../lib/respond.mjs';
import { root } from './helpers.mjs';

const text = fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8');
// JSONC -> JSON: drop // comments (none of our strings contain "//") and trailing commas.
const config = JSON.parse(text.replace(/^\s*\/\/.*$/gm, '').replace(/,(\s*[}\]])/g, '$1'));
const matches = (pattern, p) => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`).test(p);
const runsWorker = (p) => {
  const list = config.assets.run_worker_first;
  return list.some((x) => !x.startsWith('!') && matches(x, p)) && !list.some((x) => x.startsWith('!') && matches(x.slice(1), p));
};

test('run_worker_first is an array, equal to WORKER_PATHS in lib/respond.mjs', () => {
  assert.ok(Array.isArray(config.assets.run_worker_first), 'not true: that would count every asset request');
  assert.deepEqual(config.assets.run_worker_first, WORKER_PATHS);
  assert.ok(config.assets.run_worker_first.length <= 100);
});

test('the Worker runs for every route it owns and for no static asset', () => {
  for (const p of ['/', '/projects', `/projects/anything`, '/stack', '/contact', '/coffee']) assert.ok(runsWorker(p), p);
  const dist = path.join(root, 'dist');
  const built = fs.existsSync(dist) ? fs.readdirSync(dist, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => `/${path.relative(dist, path.join(e.parentPath, e.name))}`).filter((p) => p !== '/index.html') : [];
  for (const p of ['/_astro/x.js', '/fonts/a.woff2', '/favicon.svg', '/_headers', ...built]) assert.ok(!runsWorker(p), `${p} would invoke the Worker`);
});

test('assets: the Astro build output, bound as ASSETS; the entry is the Worker file', () => {
  assert.equal(config.assets.directory, './dist');
  assert.equal(config.assets.binding, 'ASSETS');
  assert.equal(config.main, 'worker/index.mjs');
  assert.ok(fs.existsSync(path.join(root, config.main)));
});

test('the apex is a Custom Domain; no account, zone or token id is written in the file', () => {
  assert.deepEqual(config.routes, [{ pattern: 'const-nishant.in', custom_domain: true }]);
  for (const key of ['account_id', 'zone_id', 'api_token', 'vars', 'kv_namespaces', 'd1_databases', 'r2_buckets']) assert.ok(!(key in config), key);
  assert.ok(!/[0-9a-f]{32}/i.test(text), 'a 32-character id');
});

test('compatibility_date is a real date that is not in the future', () => {
  assert.match(config.compatibility_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(new Date(config.compatibility_date) <= new Date());
});

test('only the Custom Domain serves the site: no workers.dev address, no preview URLs', () => {
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
});
