// The GitHub Actions files, checked as text: what triggers a deploy, that nothing about the VM is written in
// the repository, and that untrusted values never reach a shell through ${{ }}.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { root } from './helpers.mjs';

const read = (f) => fs.readFileSync(path.join(root, '.github', 'workflows', f), 'utf8');
const deploy = read('deploy.yml');
const ci = read('ci.yml');
const code = (t) => t.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

test('deploy runs only after CI succeeded on a push to master, one at a time, in the production environment', () => {
  assert.match(deploy, /^on:\n  workflow_run:\n    workflows: \[CI\]\n    types: \[completed\]\n    branches: \[master\]/m);
  assert.match(deploy, /if: github\.event\.workflow_run\.conclusion == 'success' && github\.event\.workflow_run\.event == 'push'/);
  assert.match(deploy, /environment: production/);
  assert.match(deploy, /concurrency:\n  group: deploy-production\n  cancel-in-progress: false/);
  assert.match(deploy, /ref: \$\{\{ github\.event\.workflow_run\.head_sha \}\}/, 'builds the commit CI tested');
  assert.match(deploy, /^permissions:\n  contents: read$/m);
  assert.match(ci, /^name: CI$/m);
});

test('the workflow that triggers it is named CI, so the trigger cannot silently stop matching', () => {
  assert.match(ci, /^name: CI\n/);
});

test('the VM is described by secrets only: no host, address, user, key or e-mail in the file', () => {
  const c = code(deploy);
  for (const s of ['DEPLOY_HOST', 'DEPLOY_USER', 'DEPLOY_SSH_KEY', 'DEPLOY_KNOWN_HOSTS']) assert.ok(c.includes(`secrets.${s}`), s);
  assert.ok(!/\b\d{1,3}(\.\d{1,3}){3}\b/.test(c), 'an IP address is written in the workflow');
  assert.ok(!/BEGIN [A-Z ]*PRIVATE KEY|ssh-(ed25519|rsa) AAAA/.test(c), 'a key is written in the workflow');
  assert.ok(!/@[\w-]+\.[a-z]{2,}/i.test(c.replace(/\$DEPLOY_USER@\$DEPLOY_HOST/g, '')), 'an address is written in the workflow');
  assert.ok(!/const-nishant\.in/.test(c), 'the domain is written in the workflow (use the SITE_URL variable)');
});

test('SSH is strict: pinned host key, no scanning on the fly, no password, identity only from the secret', () => {
  const c = code(deploy);
  assert.ok(!/ssh-keyscan/.test(c));
  assert.ok(!/StrictHostKeyChecking=(no|accept-new)/.test(c));
  assert.equal((c.match(/StrictHostKeyChecking=yes/g) || []).length, 2); // rsync's ssh and the activation call
  assert.ok(c.includes('BatchMode=yes') && c.includes('IdentitiesOnly=yes'));
  assert.ok(c.includes('chmod 600 ~/.ssh/deploy_key'));
});

test('upload is one rsync of the staged release, and activation is the only command sent', () => {
  const c = code(deploy);
  assert.equal((c.match(/\brsync\b/g) || []).length, 1);
  assert.match(c, /cp -R server lib content "stage\/\$release\/"/);
  assert.match(c, /cp -R build-meta "stage\/\$release\/meta"/);
  assert.match(c, /"activate \$RELEASE"/);
  assert.match(c, /release="\$\{SHA:0:12\}"/);
});

test('no ${{ }} expression inside a run: script (values go through env: and are used as shell variables)', () => {
  for (const [name, text] of [['deploy', deploy], ['ci', ci]]) {
    let inRun = false;
    let indent = 0;
    for (const line of text.split('\n')) {
      const run = /^(\s*)(- )?run:\s*(\|.*)?$/.exec(line);
      if (run && run[3]) { inRun = true; indent = run[1].length + (run[2] ? 2 : 0); continue; }
      if (inRun && line.trim() && line.search(/\S/) <= indent) inRun = false;
      if (inRun) assert.ok(!line.includes('${{'), `${name}: expression inside a run block: ${line.trim()}`);
      else if (/\brun:\s*\S/.test(line)) assert.ok(!line.includes('${{'), `${name}: expression in a run line: ${line.trim()}`);
    }
  }
});

test('actions are the official ones at a major version; Node comes from .nvmrc', () => {
  for (const t of [deploy, ci]) {
    for (const m of t.matchAll(/uses: ([\w./-]+)@(\S+)/g)) { assert.match(m[1], /^actions\//, m[0]); assert.match(m[2], /^v\d+$/, m[0]); }
    assert.ok(t.includes('node-version-file: .nvmrc'));
  }
});

test('CI installs Caddy from the official repository so the Caddyfile is validated there', () => {
  assert.match(ci, /dl\.cloudsmith\.io\/public\/caddy\/stable/);
  assert.ok(ci.indexOf('Install Caddy') < ci.indexOf('npm test'));
});

test('the optional smoke test checks text, JSON, X-Hire-Me, the teapot and the CSP', () => {
  assert.match(deploy, /if: vars\.SITE_URL != ''/);
  for (const s of ["Accept: application/json", "x-hire-me", "= 418", "content-security-policy"]) assert.ok(deploy.toLowerCase().includes(s.toLowerCase()), s);
});
