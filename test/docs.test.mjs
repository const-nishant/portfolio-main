// docs/deploy.md must stay true to the files it describes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { WORKER_PATHS } from '../lib/respond.mjs';
import { raw, root } from './helpers.mjs';

const doc = fs.readFileSync(path.join(root, 'docs', 'deploy.md'), 'utf8');
const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'deploy.yml'), 'utf8');

test('the runbook covers the hand steps, token, cutover, CAA, Pages, rollback and the go-live checklist', () => {
  const headings = doc.split('\n').filter((l) => /^## /.test(l)).join('\n').toLowerCase();
  for (const topic of ['by hand', 'api token', 'cutover', 'disabling github pages', 'rollback', 'go-live checklist']) assert.ok(headings.includes(topic), topic);
  for (const caa of ['letsencrypt.org', 'pki.goog', 'ssl.com', 'sectigo.com']) assert.ok(doc.includes(caa), caa);
});

test('it records that plain-HTTP delivery to the Worker was measured, keeps the check first, and protects the other hostnames', () => {
  assert.match(doc, /Confirmed on the real edge/);
  assert.match(doc, /not ssl and http\.host ne "const-nishant\.in"/);
  assert.ok(doc.indexOf('curl -i http://const-nishant.in/') > 0);
  assert.match(doc, /Always Use HTTPS: OFF/);
  assert.match(doc, /empty body/);
});

test('every repository file it names exists', () => {
  const named = new Set([...doc.matchAll(/`((?:worker|lib|tools|\.github)\/[\w./-]+|wrangler\.jsonc|dist\/_headers)`/g)].map((m) => m[1]));
  assert.ok(named.size >= 6);
  for (const f of named) if (!f.startsWith('dist/')) assert.ok(fs.existsSync(path.join(root, f)), `${f} is named in the runbook but does not exist`);
});

test('the secrets table is exactly the secrets the workflow uses', () => {
  const used = new Set([...workflow.matchAll(/secrets\.(\w+)/g)].map((m) => m[1]));
  const documented = new Set([...doc.matchAll(/\| `(CLOUDFLARE_\w+)` \|/g)].map((m) => m[1]));
  assert.deepEqual([...used].sort(), [...documented].sort());
});

test('the run_worker_first paths in the runbook are the ones in lib/respond.mjs', () => {
  const block = /```\n(\/ [^\n]*)\n```/.exec(doc)?.[1];
  assert.ok(block, 'path block');
  assert.deepEqual(block.trim().split(/\s+/), WORKER_PATHS);
});

test('the checklist exercises the things the Worker promises', () => {
  for (const s of ['/coffee', 'Accept: application/json', 'x-hire-me', 'content-security-policy', 'strict-transport-security', 'immutable', '375', 'reduced motion', 'nishant --version', 'www.const-nishant.in', 'wrangler rollback']) assert.ok(doc.toLowerCase().includes(s.toLowerCase()), s);
});

test('the runbook does not contain the address, a phone number or a date of birth', () => {
  const mail = raw.contact.find((c) => c.k === 'mail').v;
  assert.ok(!doc.includes(mail));
  assert.ok(!/\b\d{10}\b|\+\d{2}[\s-]?\d{5}/.test(doc));
});

test('IP addresses in the runbook are only the GitHub Pages ones to remove and the documentation placeholder', () => {
  const ips = [...doc.matchAll(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g)].map((m) => m[0]);
  for (const ip of ips) assert.match(ip, /^(185\.199\.(108|109|110|111)\.153|192\.0\.2\.1)$/, ip);
});

test('the deployed redirect rules are written exactly, and no DNS backup is kept in the repository', () => {
  assert.ok(doc.includes('(http.host eq "www.const-nishant.in")'));
  assert.ok(doc.includes('concat("https://const-nishant.in", http.request.uri.path)'));
  assert.ok(doc.includes('(not ssl and http.host ne "const-nishant.in")'));
  assert.ok(doc.includes('concat("https://", http.host, http.request.uri.path)'));
  assert.ok(doc.indexOf('*www to apex*') > 0 && doc.indexOf('*www to apex*') < doc.indexOf('*HTTPS for every host except the apex*'), 'rule 1 is www');
  // the DNS backup is the maintainer's own: it is not in the repository and the runbook does not point at one
  assert.ok(!fs.existsSync(path.join(root, 'docs', 'dns-backup-github-pages.json')));
  assert.ok(!doc.includes('dns-backup'));
});

test('the old VM design is gone from master (it lives on archive/vm-deploy)', () => {
  for (const f of ['deploy', 'server']) assert.ok(!fs.existsSync(path.join(root, f)), f);
  assert.ok(doc.includes('archive/vm-deploy'));
});

test('the runbook says which Cloudflare settings must stay off, and why curl needs it', () => {
  for (const s of ['Bot Fight Mode', 'JavaScript detections', 'Web Analytics', 'Always Use HTTPS', 'challenge', 'curl` is a primary interface']) assert.ok(doc.includes(s), s);
  assert.ok(doc.includes('| **off** |') && !/Bot Fight Mode[^\n]*\| \*\*on\*\*/.test(doc));
  assert.match(doc, /`workers_dev` is `false`/);
});

test('removed hostnames are not in the runbook', () => {
  for (const h of ['studylyon', 'offbeat-dev-api']) assert.ok(!doc.includes(h), h);
});

test('the runbook says what GitHub allows for the user-site repository: the custom domain is cleared, Pages itself cannot be unpublished', () => {
  assert.match(doc, /Deactivating GitHub pages for this repository is not\s+allowed/);
  assert.ok(doc.includes('{"cname": null}'));
});
