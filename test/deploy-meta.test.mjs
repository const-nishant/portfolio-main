import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildCsp, buildMeta, headersCaddy, inlineScripts, sha256 } from '../tools/deploy-meta.mjs';
import { raw, root, tempRoot } from './helpers.mjs';

const MAIL = raw.contact.find((c) => c.k === 'mail').v;

test('inlineScripts: runs-code scripts only (not src, not JSON data, not empty)', () => {
  const html = `<script>var a=1</script><script src="/x.js"></script><script type="module" src="/m.js"></script>
    <script type="application/json" id="d">{"a":1}</script><script type="module">import './a.js'</script><script> </script>
    <SCRIPT is:x>two</SCRIPT>`;
  assert.deepEqual(inlineScripts(html), ['var a=1', "import './a.js'", 'two']);
});

test('sha256 is the CSP form of the exact text, base64', () => {
  const body = '\n  (function () { var t; })();\n';
  assert.equal(sha256(body), `'sha256-${crypto.createHash('sha256').update(body).digest('base64')}'`);
});

test('the CSP lists each inline script once and allows nothing the page does not load', () => {
  const csp = buildCsp(['<script>a()</script>', '<script>a()</script><script>b()</script>', '<script src="/x.js"></script>']);
  assert.equal((csp.match(/sha256-/g) || []).length, 2);
  const directives = Object.fromEntries(csp.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));
  assert.deepEqual(directives['default-src'], ["'none'"]);
  assert.ok(directives['script-src'].includes("'self'") && !directives['script-src'].includes("'unsafe-inline'") && !directives['script-src'].includes("'unsafe-eval'"));
  assert.deepEqual(directives['connect-src'], ["'none'"]);
  assert.deepEqual(directives['frame-ancestors'], ["'none'"]);
  assert.deepEqual(directives['object-src'], ["'none'"]);
  assert.deepEqual(directives['base-uri'], ["'none'"]);
  assert.deepEqual(directives['form-action'], ["'none'"]);
  assert.deepEqual(directives['font-src'], ["'self'"]);
  assert.ok(!/https?:/.test(csp), 'no third-party origin');
});

test('headers.caddy: the two snippets, with the address from content and the CSP, quoted', () => {
  const text = headersCaddy({ hire: MAIL, csp: "default-src 'none'" });
  assert.match(text, /^\(hire_header\) \{\n\theader X-Hire-Me "[^"]+"\n\}$/m);
  assert.ok(text.includes(`header X-Hire-Me "${MAIL}"`));
  assert.ok(text.includes(`header Content-Security-Policy "default-src 'none'"`));
  assert.throws(() => headersCaddy({ hire: 'a"b', csp: 'x' }), /cannot go in a Caddyfile string/);
  assert.throws(() => headersCaddy({ hire: 'a\nb', csp: 'x' }), /cannot go in a Caddyfile string/);
});

test('buildMeta reads the address from content/contact.json (a different address gives a different file) and the hashes from dist/', () => {
  const dir = tempRoot();
  fs.mkdirSync(path.join(dir, 'dist'));
  fs.writeFileSync(path.join(dir, 'dist', 'index.html'), '<html><script>x()</script><script type="application/json">{}</script></html>');
  const contactFile = path.join(dir, 'content', 'contact.json');
  const contact = JSON.parse(fs.readFileSync(contactFile, 'utf8'));
  contact.find((c) => c.k === 'mail').v = 'someone-else@example.test';
  fs.writeFileSync(contactFile, JSON.stringify(contact));
  const meta = buildMeta(dir);
  assert.equal(meta.hire, 'someone-else@example.test');
  assert.ok(meta.caddy.includes('X-Hire-Me "someone-else@example.test"'));
  assert.ok(meta.csp.includes(sha256('x()')));
  assert.ok(!meta.caddy.includes(MAIL));
});

test('buildMeta refuses to run without a build', () => {
  const dir = tempRoot();
  assert.throws(() => buildMeta(dir), /run the build first/);
});

test('the real build: every inline script in dist/index.html is covered by build-meta/csp.txt', { skip: !fs.existsSync(path.join(root, 'dist', 'index.html')) || !fs.existsSync(path.join(root, 'build-meta', 'csp.txt')) }, () => {
  const html = fs.readFileSync(path.join(root, 'dist', 'index.html'), 'utf8');
  const csp = fs.readFileSync(path.join(root, 'build-meta', 'csp.txt'), 'utf8');
  const scripts = inlineScripts(html);
  assert.ok(scripts.length >= 1);
  for (const s of scripts) assert.ok(csp.includes(sha256(s)), `no hash for: ${s.slice(0, 50)}`);
  assert.equal(fs.readFileSync(path.join(root, 'build-meta', 'x-hire-me.txt'), 'utf8').trim(), MAIL);
});
