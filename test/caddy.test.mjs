// The Caddyfile can't run here without Caddy, so: (1) the real matcher patterns are read out of the file
// and evaluated against a table of requests, (2) the things that must be in it are checked as text,
// (3) `caddy validate` runs when the binary is installed (CI installs it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { root } from './helpers.mjs';

const text = fs.readFileSync(path.join(root, 'deploy', 'Caddyfile'), 'utf8');
const lines = text.split('\n').map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean); // comments gone
const code = lines.join('\n');

// ---- (1) routing ----

// The patterns contain no spaces, so the last word of the line is the pattern.
const regexOf = (line) => { const pattern = line.split(/\s+/).at(-1); const i = pattern.startsWith('(?i)'); return new RegExp(pattern.replace(/^\(\?i\)/, ''), i ? 'i' : ''); };
const glob = (g) => new RegExp(`^${g.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
const find = (re) => { const l = lines.filter((x) => re.test(x)); assert.equal(l.length, 1, `expected one line matching ${re}, got ${l.length}`); return l[0]; };

const coffeePaths = find(/^@coffee path /).split(/\s+/).slice(2);
const accept = regexOf(find(/^header_regexp accept Accept /));
const notHtml = regexOf(find(/^not header_regexp html Accept /));
const ua = regexOf(find(/^header_regexp ua User-Agent /));
const skipLine = lines[lines.findIndex((l) => /^header_regexp ua /.test(l)) + 1]; // the line after it, inside @curl
assert.match(skipLine, /^not path /);
const skip = skipLine.split(/\s+/).slice(2).map(glob);

/** Which backend answers: the same rules, in the same order, as the handle blocks of (node_routes). */
function route({ path: p, ua: agent = '', accept: acc }) {
  if (coffeePaths.includes(p)) return 'node';
  if (acc !== undefined && accept.test(acc) && !notHtml.test(acc)) return 'node';
  if (ua.test(agent) && !skip.some((g) => g.test(p))) return 'node';
  return 'static';
}

const BROWSER = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const HTML = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

test('curl and wget get the Node server, on every route', () => {
  for (const agent of ['curl/8.9.1', 'curl/7.68.0', 'Wget/1.21.4', 'wget/1.20', 'CURL/8.0']) {
    for (const p of ['/', '/projects', '/projects/sonorus', '/stack', '/contact', '/nope']) assert.equal(route({ path: p, ua: agent, accept: '*/*' }), 'node', `${agent} ${p}`);
  }
});

test('curl asking for a build asset gets the file, not a 404 from Node', () => {
  for (const p of ['/_astro/index.abc.css', '/_astro/x.js', '/fonts/jetbrains-mono.6c0b1b3099.woff2']) assert.equal(route({ path: p, ua: 'curl/8.9.1' }), 'static', p);
});

test('browsers get static files, including every path a browser may ask for', () => {
  for (const p of ['/', '/projects', '/stack', '/contact', '/projects/sonorus', '/_astro/x.js', '/favicon.ico']) assert.equal(route({ path: p, ua: BROWSER, accept: HTML }), 'static', p);
});

test('Accept: application/json goes to Node unless the same header also accepts HTML', () => {
  for (const acc of ['application/json', 'application/json, text/plain, */*', 'text/plain, application/json;q=0.9', 'APPLICATION/JSON']) assert.equal(route({ path: '/projects', ua: BROWSER, accept: acc }), 'node', acc);
  for (const acc of [HTML, 'text/html,application/json', '*/*', 'text/css', 'image/avif,image/webp,*/*;q=0.8']) assert.equal(route({ path: '/projects', ua: BROWSER, accept: acc }), 'static', acc);
});

test('/coffee goes to Node for everyone, browsers included (they get the same 418 text)', () => {
  for (const p of ['/coffee', '/coffee/']) assert.equal(route({ path: p, ua: BROWSER, accept: HTML }), 'node', p);
  assert.equal(route({ path: '/coffeepot', ua: BROWSER, accept: HTML }), 'static');
  assert.equal(route({ path: '/coffee/x', ua: BROWSER, accept: HTML }), 'static');
});

test('look-alike agents are not curl: the pattern is anchored at the start and wants the slash', () => {
  for (const agent of ['Mozilla/5.0 curl/8', 'curlbot/1.0', 'my-curl/1', 'python-requests/2.31', 'Wgetter/1', '', 'Googlebot/2.1']) assert.equal(route({ path: '/', ua: agent, accept: HTML }), 'static', agent);
});

// ---- (2) what must be in the file ----

const block = (head) => { const start = lines.findIndex((l) => l === `${head} {`); assert.ok(start >= 0, `no block "${head}"`); let depth = 0; for (let i = start; i < lines.length; i++) { if (lines[i].endsWith('{')) depth++; if (lines[i] === '}') depth--; if (depth === 0) return lines.slice(start, i + 1).join('\n'); } throw new Error('unbalanced'); };

test('braces balance', () => { assert.equal((code.match(/\{/g) || []).length, (code.match(/\}/g) || []).length); });

test('www redirects to the apex permanently, keeping the path', () => {
  const b = block('www.const-nishant.in');
  assert.ok(b.includes('redir https://const-nishant.in{uri} permanent'));
});

test('the apex serves dist/ (the current release) and proxies only to the local Node server', () => {
  const b = block('const-nishant.in');
  assert.ok(b.includes('root * /srv/nishant/current/site'));
  assert.ok(b.includes('file_server'));
  assert.ok(b.includes('encode zstd gzip'));
  const upstreams = [...code.matchAll(/reverse_proxy (\S+)/g)].map((m) => m[1]);
  assert.ok(upstreams.length >= 3);
  for (const u of upstreams) assert.equal(u, '127.0.0.1:8080');
});

test('X-Hire-Me is applied to every site block from the generated snippet, never typed in the file', () => {
  for (const head of ['www.const-nishant.in', 'http://const-nishant.in', 'const-nishant.in']) assert.ok(block(head).includes('import hire_header'), head);
  assert.ok(!/x-hire-me/i.test(code.replace(/import hire_header|\(hire_header\)/g, '')), 'the header name or an address is written in the Caddyfile');
  assert.ok(!/@/.test(code.replace(/@\w+/g, '').replace(/\{uri\}/g, '')), 'an e-mail address is written in the Caddyfile');
  assert.ok(code.includes('import /srv/nishant/current/meta/headers.caddy'));
});

test('security headers: HSTS, nosniff, referrer policy, and the generated CSP on the static responses', () => {
  const sec = block('(security_headers)');
  assert.match(sec, /Strict-Transport-Security "max-age=31536000; includeSubDomains"/);
  assert.match(sec, /X-Content-Type-Options "nosniff"/);
  assert.match(sec, /Referrer-Policy "strict-origin-when-cross-origin"/);
  assert.ok(block('const-nishant.in').includes('import security_headers'));
  assert.ok(block('www.const-nishant.in').includes('import security_headers'));
  assert.ok(block('const-nishant.in').includes('import page_csp'));
  assert.ok(!/Content-Security-Policy/i.test(code.replace(/page_csp/g, '')), 'the policy is written by hand in the Caddyfile');
});

test('caching: hashed files immutable for a year, HTML no-cache, and Vary on User-Agent and Accept', () => {
  const b = block('const-nishant.in');
  assert.match(b, /header @hashed Cache-Control "public, max-age=31536000, immutable"/);
  assert.match(b, /@hashed path \/_astro\/\* \/fonts\/\*/);
  assert.match(b, /header @page Cache-Control "no-cache"/);
  assert.match(b, /header \+Vary "User-Agent, Accept"/);
});

test('plain HTTP: curl and JSON are answered, everything else is redirected to HTTPS', () => {
  const b = block('http://const-nishant.in');
  assert.ok(b.includes('import node_routes'));
  assert.ok(b.includes('redir https://const-nishant.in{uri} permanent'));
});

test('no TLS settings to get wrong: automatic HTTPS stays on', () => {
  assert.ok(!/auto_https|tls\s|local_certs|skip_install_trust/.test(code));
});

// ---- (3) Caddy itself, when available ----

const caddy = spawnSync('caddy', ['version'], { encoding: 'utf8' });
test('caddy validate accepts the Caddyfile with a real generated headers.caddy', { skip: caddy.status !== 0 && 'caddy is not installed' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caddy-test-'));
  fs.mkdirSync(path.join(dir, 'current', 'meta'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'current', 'site'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'current', 'meta', 'headers.caddy'), '(hire_header) {\n\theader X-Hire-Me "x@example.test"\n}\n(page_csp) {\n\theader Content-Security-Policy "default-src \'none\'"\n}\n');
  const file = path.join(dir, 'Caddyfile');
  fs.writeFileSync(file, fs.readFileSync(path.join(root, 'deploy', 'Caddyfile'), 'utf8').replaceAll('/srv/nishant', dir));
  const out = execFileSync('caddy', ['validate', '--config', file, '--adapter', 'caddyfile'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.ok(out === '' || /valid/i.test(out));
});
