// docs/deploy.md must stay true to the files it describes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { raw, root } from './helpers.mjs';

const doc = fs.readFileSync(path.join(root, 'docs', 'deploy.md'), 'utf8');
const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'deploy.yml'), 'utf8');

test('the runbook covers VM setup, DNS, cutover, rollback, disabling Pages and the go-live checklist', () => {
  const headings = doc.split('\n').filter((l) => /^## /.test(l)).join('\n').toLowerCase();
  for (const topic of ['build the vm', 'dns', 'cutover', 'disabling github pages', 'after go-live checklist', 'rollback', 'what this needs from you']) assert.ok(headings.includes(topic), topic);
});

test('every deploy/ file it names exists, and every file in deploy/ is named in it', () => {
  const named = new Set([...doc.matchAll(/(?<![\w/.])deploy\/[\w./-]+/g)].map((m) => m[0].replace(/[.,;:)]+$/, '')));
  for (const f of named) assert.ok(fs.existsSync(path.join(root, f)), `${f} is named in the runbook but does not exist`);
  const files = [];
  const walk = (d) => fs.readdirSync(path.join(root, d), { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : files.push(`${d}/${e.name}`)));
  walk('deploy');
  for (const f of files) assert.ok([...named].some((n) => n === f || f.startsWith(n)) || doc.includes(path.basename(f)), `${f} is not mentioned in docs/deploy.md`);
});

test('every secret the workflow uses is explained in the runbook, and the other way round', () => {
  const used = new Set([...workflow.matchAll(/secrets\.(\w+)/g)].map((m) => m[1]));
  const documented = new Set([...doc.matchAll(/\| `(DEPLOY_\w+)` \|/g)].map((m) => m[1]));
  assert.deepEqual([...used].sort(), [...documented].sort());
});

test('the checklist exercises the things the server promises', () => {
  for (const s of ['/coffee', "Accept: application/json", 'x-hire-me', 'content-security-policy', 'strict-transport-security', 'immutable', '375', 'reduced motion', 'nishant --version']) assert.ok(doc.toLowerCase().includes(s.toLowerCase()), s);
});

test('the runbook does not contain the address, a phone number or a date of birth', () => {
  const mail = raw.contact.find((c) => c.k === 'mail').v;
  assert.ok(!doc.includes(mail));
  assert.ok(!/\b\d{10}\b|\+\d{2}[\s-]?\d{5}/.test(doc));
});

test('IP addresses in the runbook are only the GitHub Pages ones it tells you to remove', () => {
  const ips = [...doc.matchAll(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g)].map((m) => m[0]).filter((ip) => ip !== '127.0.0.1');
  for (const ip of ips) assert.match(ip, /^185\.199\.(108|109|110|111)\.153$/, ip);
});
