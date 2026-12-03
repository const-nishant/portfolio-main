// The Worker against the full request table (scheme x method x path x User-Agent x Accept), with a fake ASSETS
// binding, and the header set every kind of response must carry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createWorker } from '../worker/handler.mjs';
import { model, raw, root } from './helpers.mjs';

const MAIL = raw.contact.find((c) => c.k === 'mail').v;
const META = { hire: MAIL, csp: "default-src 'none'; script-src 'self'" };
const slug = raw.projects[0].slug;
const CURL = 'curl/8.9.1';
const WGET = 'Wget/1.21.4';
const BROWSER = 'Mozilla/5.0 (X11; Linux x86_64) Firefox/130.0';
const HTML = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

const seen = [];
const ASSETS = { fetch: async (request) => { seen.push(request); return new Response(request.method === 'HEAD' ? null : '<!doctype html><title>page</title>', { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=0, must-revalidate', 'x-hire-me': 'from-assets', etag: '"abc"' } }); } };
const worker = createWorker({ model, meta: META });
const call = async (scheme, method, p, ua, accept) => {
  const headers = {};
  if (ua !== undefined) headers['user-agent'] = ua;
  if (accept !== undefined) headers.accept = accept;
  seen.length = 0;
  const res = await worker.fetch(new Request(`${scheme}://const-nishant.in${p}`, { method, headers }), { ASSETS });
  return { res, text: await res.text(), assetCalls: seen.length };
};

// kind: text | json | teapot | redirect-page | redirect-https | asset | error
const TABLE = [
  // [scheme, method, path, user-agent, accept, status, kind, extra]
  ['https', 'GET', '/', CURL, '*/*', 200, 'text'],
  ['https', 'GET', '/', CURL, 'application/json', 200, 'json'],
  ['https', 'GET', '/projects', CURL, '*/*', 200, 'text'],
  ['https', 'GET', '/projects', WGET, '*/*', 200, 'text'],
  ['https', 'GET', `/projects/${slug}`, CURL, undefined, 200, 'text'],
  ['https', 'GET', '/stack', CURL, '*/*', 200, 'text'],
  ['https', 'GET', '/contact', CURL, '*/*', 200, 'text'],
  ['https', 'GET', '/projects', CURL, 'application/json', 200, 'json'],
  ['https', 'GET', '/projects', CURL, 'text/html', 302, 'redirect-page', { location: '/#projects' }],
  ['https', 'HEAD', '/projects', CURL, '*/*', 200, 'text'],
  ['https', 'GET', '/', BROWSER, HTML, 200, 'asset'],
  ['https', 'HEAD', '/', BROWSER, HTML, 200, 'asset'],
  ['https', 'GET', '/', undefined, undefined, 200, 'asset'],
  ['https', 'GET', '/', BROWSER, 'application/json', 200, 'json'],
  ['https', 'GET', '/projects', BROWSER, HTML, 302, 'redirect-page', { location: '/#projects' }],
  ['https', 'GET', '/stack', BROWSER, HTML, 302, 'redirect-page', { location: '/#synopsis' }],
  ['https', 'GET', '/contact', BROWSER, HTML, 302, 'redirect-page', { location: '/#see-also' }],
  ['https', 'GET', `/projects/${slug}`, BROWSER, HTML, 302, 'redirect-page', { location: '/#projects' }],
  ['https', 'GET', '/coffee', BROWSER, HTML, 418, 'teapot'],
  ['https', 'GET', '/coffee', CURL, '*/*', 418, 'teapot'],
  ['https', 'GET', '/coffee', CURL, 'application/json', 418, 'json'],
  ['https', 'HEAD', '/coffee', BROWSER, HTML, 418, 'teapot'],
  ['https', 'GET', '/nope', CURL, '*/*', 404, 'error'],
  ['https', 'GET', '/nope', BROWSER, HTML, 404, 'error'],
  ['https', 'GET', '/projects/nope', CURL, '*/*', 404, 'error'],
  ['https', 'GET', '/projects/nope', CURL, 'application/json', 404, 'json'],
  ['https', 'POST', '/', CURL, '*/*', 405, 'error', { allow: 'GET, HEAD' }],
  ['https', 'PUT', '/projects', BROWSER, HTML, 405, 'error', { allow: 'GET, HEAD' }],
  ['https', 'DELETE', '/coffee', CURL, '*/*', 405, 'error', { allow: 'GET, HEAD' }],
  ['https', 'OPTIONS', '/stack', BROWSER, HTML, 405, 'error', { allow: 'GET, HEAD' }],
  ['https', 'PATCH', '/projects', CURL, 'application/json', 405, 'json', { allow: 'GET, HEAD' }],
  ['https', 'GET', '/%E0%A4%A', CURL, '*/*', 400, 'error'],
  // plain HTTP: `curl const-nishant.in` has no scheme, so curl, wget and JSON clients are answered right there
  ['http', 'GET', '/', CURL, '*/*', 200, 'text'],
  ['http', 'GET', '/projects', WGET, '*/*', 200, 'text'],
  ['http', 'GET', '/projects', CURL, 'application/json', 200, 'json'],
  ['http', 'GET', '/coffee', CURL, '*/*', 418, 'teapot'],
  ['http', 'GET', '/nope', CURL, '*/*', 404, 'error'],
  ['http', 'POST', '/projects', CURL, '*/*', 405, 'error'],
  // browsers on plain HTTP go to HTTPS, keeping path and query
  ['http', 'GET', '/', BROWSER, HTML, 301, 'redirect-https', { location: 'https://const-nishant.in/' }],
  ['http', 'GET', '/projects?x=1', BROWSER, HTML, 301, 'redirect-https', { location: 'https://const-nishant.in/projects?x=1' }],
  ['http', 'GET', '/coffee', BROWSER, HTML, 301, 'redirect-https', { location: 'https://const-nishant.in/coffee' }],
  ['http', 'GET', '/', undefined, undefined, 301, 'redirect-https', { location: 'https://const-nishant.in/' }],
  ['http', 'HEAD', `/projects/${slug}`, BROWSER, HTML, 301, 'redirect-https', { location: `https://const-nishant.in/projects/${slug}` }],
  ['http', 'POST', '/', BROWSER, HTML, 405, 'error'],
];

const CT = { text: 'text/plain; charset=utf-8', json: 'application/json; charset=utf-8', teapot: 'text/plain; charset=utf-8', 'redirect-page': 'text/plain; charset=utf-8', 'redirect-https': 'text/plain; charset=utf-8', error: 'text/plain; charset=utf-8', asset: 'text/html; charset=utf-8' };

for (const [scheme, method, p, ua, accept, status, kind, extra = {}] of TABLE) {
  test(`${scheme} ${method} ${p} ua=${ua?.split('/')[0] ?? 'none'} accept=${accept ?? 'none'} -> ${status} ${kind}`, async () => {
    const { res, text, assetCalls } = await call(scheme, method, p, ua, accept);
    assert.equal(res.status, status);
    const jsonKind = kind === 'json';
    assert.equal(res.headers.get('content-type'), jsonKind ? CT.json : CT[kind === 'json' ? 'json' : kind]);
    assert.equal(assetCalls, kind === 'asset' ? 1 : 0, 'ASSETS is used for the browser page and nothing else');
    if (kind === 'asset') assert.equal(seen[0].method, method);
    if (extra.location) assert.equal(res.headers.get('location'), extra.location);
    if (extra.allow) assert.equal(res.headers.get('allow'), extra.allow);
    if (method === 'HEAD') assert.equal(text, '');
    else if (jsonKind) assert.doesNotThrow(() => JSON.parse(text));
    if (kind === 'teapot' && method !== 'HEAD') assert.match(text, /^ {12}_\n/);
    if (scheme === 'https' && method === 'GET' && kind === 'text' && p === '/projects') assert.match(text, /^ID {6}NAME/);
    if (status === 404 && kind === 'error') assert.match(text, /^nishant: no manual entry for /);
    if (status === 405 && kind === 'error') assert.equal(text, '405 method not allowed. This manual is read-only: GET and HEAD only.\n');
  });
}

// ---------- the header set, for every route type ----------

test('every response in the table carries the full header set', async () => {
  const kinds = new Set();
  for (const [scheme, method, p, ua, accept, , kind] of TABLE) {
    const { res } = await call(scheme, method, p, ua, accept);
    const label = `${scheme} ${method} ${p} (${kind})`;
    kinds.add(kind);
    assert.equal(res.headers.get('x-hire-me'), MAIL, label);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', label);
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin', label);
    assert.equal(res.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()', label);
    assert.equal(res.headers.get('vary'), 'User-Agent, Accept', label);
    if (scheme === 'https') assert.equal(res.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains', label);
    else assert.equal(res.headers.get('strict-transport-security'), null, `${label}: no HSTS over plain HTTP`);
    if (kind === 'asset') {
      assert.equal(res.headers.get('content-security-policy'), META.csp, label);
      assert.equal(res.headers.get('cache-control'), 'no-cache', label);
    } else {
      assert.equal(res.headers.get('content-security-policy'), null, label);
    }
  }
  assert.deepEqual([...kinds].sort(), ['asset', 'error', 'json', 'redirect-https', 'redirect-page', 'teapot', 'text']);
});

test('the page from ASSETS: the Worker overrides what the assets layer sent, and keeps the rest', async () => {
  const { res } = await call('https', 'GET', '/', BROWSER, HTML);
  assert.equal(res.headers.get('x-hire-me'), MAIL, 'not "from-assets"');
  assert.equal(res.headers.get('etag'), '"abc"');
});

test('a non-HTML or failing asset response gets no CSP and no forced no-cache', async () => {
  const mk = (response) => createWorker({ model, meta: META }).fetch(new Request('https://const-nishant.in/', { headers: { 'user-agent': BROWSER, accept: HTML } }), { ASSETS: { fetch: async () => response } });
  const js = await mk(new Response('x', { headers: { 'content-type': 'text/javascript' } }));
  assert.equal(js.headers.get('content-security-policy'), null);
  assert.equal(js.headers.get('x-hire-me'), MAIL);
  const missing = await mk(new Response('nope', { status: 404, headers: { 'content-type': 'text/html' } }));
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('content-security-policy'), null);
});

// ---------- the Worker is Workers-safe ----------

test('worker/ and everything it imports use no Node modules', () => {
  const files = new Set();
  const visit = (file) => {
    if (files.has(file)) return;
    files.add(file);
    for (const m of fs.readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      const spec = m[1];
      assert.ok(!spec.startsWith('node:') && !/^(fs|path|http|https|crypto|os|child_process|url|util|stream|buffer|net|zlib)$/.test(spec), `${path.relative(root, file)} imports ${spec}`);
      assert.ok(spec.startsWith('.'), `${path.relative(root, file)} imports the package "${spec}"`);
      const target = path.resolve(path.dirname(file), spec);
      if (target.endsWith('.json')) continue; // generated into build-meta/ by the build
      assert.ok(/^(worker|lib)\//.test(path.relative(root, target)), `${path.relative(root, file)} reaches ${path.relative(root, target)}`);
      assert.ok(!target.endsWith('lib/content.mjs'), 'lib/content.mjs reads files; the Worker gets content from build-meta/content.json');
      visit(target);
    }
  };
  visit(path.join(root, 'worker', 'index.mjs'));
  assert.ok(files.size >= 8);
});

test('wrangler can bundle it (dry run), and the bundle has no Node built-ins', { skip: !fs.existsSync(path.join(root, 'build-meta', 'meta.json')) }, () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'nishant-bundle-'));
  const r = spawnSync('npx', ['wrangler', 'deploy', '--dry-run', `--outdir=${out}`], { cwd: root, encoding: 'utf8', env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const bundle = fs.readFileSync(path.join(out, 'index.js'), 'utf8');
  assert.ok(!/from\s*["']node:/.test(bundle), 'the bundle imports node:');
  assert.ok(bundle.includes('no manual entry'), 'the 404 copy is in the bundle');
});
