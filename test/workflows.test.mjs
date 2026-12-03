// The GitHub Actions files, checked as text: what triggers a deploy, that nothing about the account is
// written in the repository, and that untrusted values never reach a shell through ${{ }}.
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
  assert.match(ci, /^name: CI\n/, 'the trigger above matches this name');
});

test('the only secrets are CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID', () => {
  const used = [...new Set([...code(deploy).matchAll(/secrets\.(\w+)/g)].map((m) => m[1]))].sort();
  assert.deepEqual(used, ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN']);
  assert.ok(!/secrets\./.test(code(ci)), 'CI needs no secrets');
});

test('nothing about the account or the site is written in a workflow', () => {
  for (const t of [code(deploy), code(ci)]) {
    assert.ok(!/\b[0-9a-f]{32}\b/i.test(t), 'a 32-character id');
    assert.ok(!/\b\d{1,3}(\.\d{1,3}){3}\b/.test(t), 'an IP address');
    assert.ok(!/const-nishant\.in/.test(t), 'the domain (use the SITE_URL variable)');
    assert.ok(!/@[\w-]+\.[a-z]{2,}/i.test(t), 'an e-mail address');
  }
});

test('one build, then wrangler-action deploys; no SSH, rsync or server left over', () => {
  const c = code(deploy);
  assert.equal((c.match(/npm run build/g) || []).length, 1);
  assert.ok(c.indexOf('npm run build') < c.indexOf('cloudflare/wrangler-action'));
  assert.match(c, /uses: cloudflare\/wrangler-action@v\d+\n\s+with:\n\s+apiToken: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}\n\s+accountId: \$\{\{ secrets\.CLOUDFLARE_ACCOUNT_ID \}\}\n\s+command: deploy/);
  for (const word of ['rsync', 'ssh', 'known_hosts', 'caddy', 'systemctl']) assert.ok(!c.toLowerCase().includes(word), word);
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

test('actions are pinned to a major version; Node comes from .nvmrc', () => {
  for (const t of [deploy, ci]) {
    for (const m of t.matchAll(/uses: ([\w./-]+)@(\S+)/g)) {
      assert.match(m[1], /^(actions\/|cloudflare\/wrangler-action$)/, m[0]);
      assert.match(m[2], /^v\d+$/, m[0]);
    }
    assert.ok(t.includes('node-version-file: .nvmrc'));
  }
});

test('CI runs validate, the unit tests and both end-to-end suites', () => {
  for (const step of ['npm run validate', 'npm test', 'npm run test:e2e\n', 'npm run test:e2e:worker']) assert.ok(ci.includes(step), step);
  assert.ok(!/caddy/i.test(ci));
});

test('the optional smoke test checks text, JSON, X-Hire-Me, the teapot and the CSP', () => {
  assert.match(deploy, /if: vars\.SITE_URL != ''/);
  for (const s of ['Accept: application/json', 'x-hire-me', '= 418', 'content-security-policy']) assert.ok(deploy.toLowerCase().includes(s.toLowerCase()), s);
});
