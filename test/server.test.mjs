import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { buildModel, contactJson, contactPage, indexJson, manPage, projectJson, projectPage, projectsJson, projectsPage, stackJson, stackPage, toText } from '../lib/index.mjs';
import { createHandler, createServer, hireAddress, negotiate } from '../server/app.mjs';
import { loadContent } from '../lib/content.mjs';
import { TEAPOT } from '../server/easter.mjs';
import { model, raw, root } from './helpers.mjs';

let server;
let port;
before(async () => {
  server = createServer(model);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
});
after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));

const CURL = { 'user-agent': 'curl/8.9.1', accept: '*/*' };
const BROWSER = { 'user-agent': 'Mozilla/5.0', accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' };
const JSON_ACCEPT = { 'user-agent': 'curl/8.9.1', accept: 'application/json' };
const MAIL = raw.contact.find((c) => c.k === 'mail').v;

function request(p, { method = 'GET', headers = CURL, target = server } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: target.address().port, path: p, method, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, message: res.statusMessage, headers: res.headers, rawHeaders: res.rawHeaders, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

const slug = raw.projects[0].slug;

// ---------- the five routes, as text ----------

test('text routes answer 200 text/plain with the 78-column page', async () => {
  const cases = [['/', manPage(model)], ['/projects', projectsPage(model)], ['/stack', stackPage(model)], ['/contact', contactPage(model)], [`/projects/${slug}`, projectPage(model, model.projectBySlug[slug])]];
  for (const [p, page] of cases) {
    const r = await request(p);
    assert.equal(r.status, 200, p);
    assert.equal(r.headers['content-type'], 'text/plain; charset=utf-8', p);
    assert.equal(r.body, `${toText(page)}\n`, p);
    for (const line of r.body.split('\n')) assert.ok(line.length <= 78, `${p}: ${line}`);
    assert.equal(Number(r.headers['content-length']), Buffer.byteLength(r.body), p);
  }
});

test('every project has its page', async () => {
  for (const p of raw.projects) {
    const r = await request(`/projects/${p.slug}`);
    assert.equal(r.status, 200, p.slug);
    assert.ok(r.body.startsWith(`${p.slug.toUpperCase()}(7)`), p.slug);
  }
});

test('trailing slashes and query strings do not matter; wget and bare clients get text too', async () => {
  assert.equal((await request('/projects/')).body, (await request('/projects')).body);
  assert.equal((await request('/stack?x=1')).body, (await request('/stack')).body);
  const wget = await request('/contact', { headers: { 'user-agent': 'Wget/1.21', accept: '*/*' } });
  assert.equal(wget.body, `${toText(contactPage(model))}\n`);
  assert.equal((await request('/contact', { headers: {} })).status, 200);
});

// ---------- JSON ----------

test('Accept: application/json returns the same data as JSON', async () => {
  const cases = [['/', indexJson(model)], ['/projects', projectsJson(model)], ['/stack', stackJson(model)], ['/contact', contactJson(model)], [`/projects/${slug}`, projectJson(model.projectBySlug[slug])]];
  for (const [p, value] of cases) {
    const r = await request(p, { headers: JSON_ACCEPT });
    assert.equal(r.status, 200, p);
    assert.equal(r.headers['content-type'], 'application/json; charset=utf-8', p);
    assert.deepEqual(JSON.parse(r.body), JSON.parse(JSON.stringify(value)), p);
  }
});

test('JSON errors are JSON', async () => {
  const miss = await request('/nowhere', { headers: JSON_ACCEPT });
  assert.equal(miss.status, 404);
  assert.deepEqual(JSON.parse(miss.body), { status: 404, error: 'Not Found' });
  const slugMiss = await request('/projects/nope', { headers: JSON_ACCEPT });
  assert.deepEqual(JSON.parse(slugMiss.body), { status: 404, error: 'Not Found' });
  const post = await request('/projects', { method: 'POST', headers: JSON_ACCEPT });
  assert.deepEqual(JSON.parse(post.body), { status: 405, error: 'Method Not Allowed' });
});

test('negotiate: JSON only when asked for and HTML is not also asked for; q=0 means no', () => {
  assert.equal(negotiate('application/json').json, true);
  assert.equal(negotiate('application/json, text/plain, */*').json, true);
  assert.equal(negotiate('text/html,application/json').json, false);
  assert.equal(negotiate('application/json;q=0').json, false);
  assert.equal(negotiate('*/*').json, false);
  assert.equal(negotiate(undefined).json, false);
  assert.equal(negotiate('text/html,application/xhtml+xml;q=0.9').html, true);
  assert.equal(negotiate('text/html;q=0').html, false);
});

// ---------- errors ----------

test('unknown path and unknown slug: the "no manual entry" 404 text', async () => {
  const a = await request('/nowhere');
  assert.equal(a.status, 404);
  assert.equal(a.headers['content-type'], 'text/plain; charset=utf-8');
  assert.equal(a.body, 'nishant: no manual entry for /nowhere\n\nTry: curl const-nishant.in/projects\n');
  const b = await request('/projects/nope');
  assert.equal(b.status, 404);
  assert.equal(b.body, 'nishant: no manual entry for /projects/nope\n\nTry: curl const-nishant.in/projects\n');
  assert.equal((await request('/projects/a/b')).status, 404);
});

test('only GET and HEAD: other methods get 405 with an Allow header', async () => {
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    const r = await request('/projects', { method });
    assert.equal(r.status, 405, method);
    assert.equal(r.headers.allow, 'GET, HEAD');
    assert.equal(r.body, '405 method not allowed. This manual is read-only: GET and HEAD only.\n');
  }
});

test('a broken percent-escape is a 400, not a crash', async () => {
  assert.equal((await request('/%E0%A4%A')).status, 400);
  assert.equal((await request('/projects')).status, 200); // still serving
});

test('HEAD returns the headers of GET and no body', async () => {
  const get = await request('/projects');
  const head = await request('/projects', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
  assert.equal(head.headers['content-length'], get.headers['content-length']);
  assert.equal(head.headers['x-hire-me'], MAIL);
});

test('Vary names what the answer depends on, on every response', async () => {
  for (const p of ['/', '/projects', '/nowhere', '/coffee']) assert.equal((await request(p)).headers.vary, 'User-Agent, Accept', p);
});

// ---------- browsers ----------

test('a browser asking for a text route is sent to the matching part of the page', async () => {
  const to = { '/projects': '/#projects', '/stack': '/#synopsis', '/contact': '/#see-also', [`/projects/${slug}`]: '/#projects' };
  for (const [p, location] of Object.entries(to)) {
    const r = await request(p, { headers: BROWSER });
    assert.equal(r.status, 302, p);
    assert.equal(r.headers.location, location, p);
  }
  assert.equal((await request('/projects', { headers: CURL })).status, 200); // curl is not redirected
});

// ---------- /coffee ----------

test('/coffee is a 418 teapot with the exact line and an ASCII drawing', async () => {
  const r = await request('/coffee');
  assert.equal(r.status, 418);
  assert.equal(r.message, "I'm a teapot");
  assert.equal(r.headers['content-type'], 'text/plain; charset=utf-8');
  const lines = r.body.trimEnd().split('\n');
  assert.equal(lines.at(-1), "418 I'm a teapot — try /projects instead");
  assert.equal(lines.at(-2), '');
  assert.deepEqual(lines.slice(0, TEAPOT.length), TEAPOT);
  for (const l of lines) assert.ok(l.length <= 78, l);
  for (const l of TEAPOT) assert.match(l, /^[\x20-\x7e]*$/); // plain ASCII
  assert.ok(TEAPOT.length <= 10);
});

test('/coffee with Accept: application/json is exactly {"status":418,"error":"I\'m a teapot"}', async () => {
  const r = await request('/coffee', { headers: JSON_ACCEPT });
  assert.equal(r.status, 418);
  assert.equal(r.headers['content-type'], 'application/json; charset=utf-8');
  assert.equal(r.body.trimEnd(), '{"status":418,"error":"I\'m a teapot"}');
});

test('/coffee for a browser is the same 418 text, not a redirect', async () => {
  const curl = await request('/coffee');
  const browser = await request('/coffee', { headers: BROWSER });
  assert.equal(browser.status, 418);
  assert.equal(browser.headers.location, undefined);
  assert.equal(browser.body, curl.body);
  const both = await request('/coffee', { headers: { accept: 'text/html,application/json' } });
  assert.equal(both.status, 418);
});

test('/coffee also answers HEAD and trailing slash; other methods are 405 like everywhere else', async () => {
  assert.equal((await request('/coffee/', { method: 'HEAD' })).status, 418);
  assert.equal((await request('/coffee', { method: 'POST' })).status, 405);
});

// ---------- X-Hire-Me ----------

test('X-Hire-Me is on every response and carries the address from content/contact.json', async () => {
  const calls = [
    ['/', CURL], ['/projects', CURL], [`/projects/${slug}`, CURL], ['/stack', CURL], ['/contact', CURL],
    ['/', JSON_ACCEPT], ['/projects', BROWSER], ['/nowhere', CURL], ['/projects/nope', CURL], ['/coffee', CURL], ['/coffee', JSON_ACCEPT], ['/%E0%A4%A', CURL],
  ];
  const seen = new Set();
  for (const [p, headers] of calls) {
    const r = await request(p, { headers });
    assert.equal(r.headers['x-hire-me'], MAIL, `${p} (${r.status})`);
    seen.add(r.status);
  }
  const post = await request('/', { method: 'POST' });
  assert.equal(post.headers['x-hire-me'], MAIL);
  for (const status of [200, 302, 404, 418, 400]) assert.ok(seen.has(status), `no ${status} in the sample`);
  const r = await request('/');
  assert.ok(r.rawHeaders.includes('X-Hire-Me'), 'header name spelled X-Hire-Me');
});

test('the address is read, not typed: changing the content changes the header, and no mail means no server', async () => {
  const content = loadContent(root);
  const other = structuredClone(content);
  other.contact.find((c) => c.k === 'mail').v = 'someone-else@example.test';
  const s = http.createServer(createHandler(buildModel(other)));
  await new Promise((resolve) => s.listen(0, '127.0.0.1', resolve));
  try {
    const r = await request('/', { target: s });
    assert.equal(r.headers['x-hire-me'], 'someone-else@example.test');
  } finally {
    await new Promise((resolve) => { s.close(resolve); s.closeAllConnections(); });
  }

  const none = structuredClone(content);
  none.contact = none.contact.filter((c) => c.k !== 'mail');
  assert.throws(() => hireAddress(buildModel(none)), /no "mail" entry/);
  assert.throws(() => createHandler(buildModel(none)), /X-Hire-Me/);
});

test('the address is not written in any source file of lib/, server/ or src/', () => {
  const files = [];
  for (const dir of ['lib', 'server', 'src']) for (const f of fs.readdirSync(path.join(root, dir), { recursive: true })) if (/\.(mjs|astro|js)$/.test(f)) files.push(path.join(root, dir, f));
  for (const f of files) assert.ok(!fs.readFileSync(f, 'utf8').includes(MAIL), `${f} contains the address`);
});

// ---------- the hidden things stay hidden ----------

test('neither /coffee nor X-Hire-Me appears in the man page, the other pages, the JSON or the error texts', async () => {
  const everything = [];
  for (const p of ['/', '/projects', '/stack', '/contact', `/projects/${slug}`, '/nowhere', '/projects/nope']) {
    for (const headers of [CURL, JSON_ACCEPT]) everything.push((await request(p, { headers })).body);
  }
  const post = await request('/', { method: 'POST' });
  everything.push(post.body);
  const text = everything.join('\n').toLowerCase();
  for (const word of ['coffee', 'teapot', 'x-hire-me', '418', 'hire']) assert.ok(!text.includes(word), word);
});
