// The site behind the Worker under `wrangler dev`: text, JSON, the teapot, errors, the page and its headers.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const csp = fs.readFileSync(path.join(root, 'build-meta', 'csp.txt'), 'utf8').trim();
const mail = fs.readFileSync(path.join(root, 'build-meta', 'x-hire-me.txt'), 'utf8').trim();
const font = fs.readdirSync(path.join(root, 'dist', 'fonts')).find((f) => f.endsWith('.woff2'));
const curl = { 'user-agent': 'curl/8.9.1', accept: '*/*' };
const browser = { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) Firefox/130.0', accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8' };

function expectCommonHeaders(h) {
  expect(h['x-hire-me']).toBe(mail);
  expect(h['strict-transport-security']).toBe('max-age=31536000; includeSubDomains');
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(h['permissions-policy']).toContain('camera=()');
}

test('curl gets the plain-text manual, 78 columns, with the full header set', async ({ request }) => {
  const r = await request.get('/projects', { headers: curl });
  expect(r.status()).toBe(200);
  expect(r.headers()['content-type']).toBe('text/plain; charset=utf-8');
  expect(r.headers().vary).toBe('User-Agent, Accept');
  expectCommonHeaders(r.headers());
  const body = await r.text();
  expect(body).toMatch(/^ID +NAME/);
  for (const line of body.split('\n')) expect(line.length).toBeLessThanOrEqual(78);
  expect(await (await request.get('/', { headers: curl })).text()).toMatch(/^NISHANT\(1\)/);
  expect((await request.get('/stack', { headers: curl })).status()).toBe(200);
  expect((await request.get('/contact', { headers: curl })).status()).toBe(200);
});

test('Accept: application/json returns JSON', async ({ request }) => {
  const r = await request.get('/projects', { headers: { ...curl, accept: 'application/json' } });
  expect(r.status()).toBe(200);
  expect(r.headers()['content-type']).toBe('application/json; charset=utf-8');
  expectCommonHeaders(r.headers());
  expect(JSON.parse(await r.text())).toBeTruthy();
});

test('/coffee is a 418 teapot, as text and as JSON', async ({ request }) => {
  const t = await request.get('/coffee', { headers: browser });
  expect(t.status()).toBe(418);
  expect(await t.text()).toContain("418 I'm a teapot");
  expectCommonHeaders(t.headers());
  const j = await request.get('/coffee', { headers: { ...curl, accept: 'application/json' } });
  expect(j.status()).toBe(418);
  expect(JSON.parse(await j.text())).toEqual({ status: 418, error: "I'm a teapot" });
});

test('404 and 405 use the approved copy', async ({ request }) => {
  const nope = await request.get('/nope', { headers: curl });
  expect(nope.status()).toBe(404);
  expect(await nope.text()).toBe('nishant: no manual entry for /nope\n\nTry: curl const-nishant.in/projects\n');
  expectCommonHeaders(nope.headers());
  const post = await request.post('/projects', { headers: curl });
  expect(post.status()).toBe(405);
  expect(post.headers().allow).toBe('GET, HEAD');
  expect(await post.text()).toBe('405 method not allowed. This manual is read-only: GET and HEAD only.\n');
  expectCommonHeaders(post.headers());
});

test('a browser gets the page with the CSP, no-cache and the security headers; text routes redirect to sections', async ({ request }) => {
  const r = await request.get('/', { headers: browser });
  expect(r.status()).toBe(200);
  expect(r.headers()['content-type']).toContain('text/html');
  expect(r.headers()['content-security-policy']).toBe(csp);
  expect(r.headers()['cache-control']).toBe('no-cache');
  expect(r.headers().vary).toBe('User-Agent, Accept');
  expectCommonHeaders(r.headers());
  const to = await request.get('/projects', { headers: browser, maxRedirects: 0 });
  expect(to.status()).toBe(302);
  expect(to.headers().location).toContain('/#projects');
});

test('hashed assets skip the Worker and still get their headers from _headers', async ({ request }) => {
  const f = await request.get(`/fonts/${font}`, { headers: browser });
  expect(f.status()).toBe(200);
  expect(f.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  expectCommonHeaders(f.headers());
});

test('the page loads and works under the CSP: no violation, no console error, fonts apply', async ({ page }) => {
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => { (window.__csp ||= []).push(`${e.violatedDirective} ${e.blockedURI}`); }));
  const response = await page.goto('/');
  expect(response.headers()['content-security-policy']).toBe(csp);
  await page.locator('.seg button').first().click();
  await page.locator('#builder-ctl .filter').first().click();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => window.__csp || [])).toEqual([]);
  expect(problems).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-js'))).toBe(true);
  expect(await page.evaluate(() => document.fonts.check("14px 'JetBrains Mono'"))).toBe(true);
});
