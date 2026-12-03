// The page works under the Content-Security-Policy production sends (e2e/serve.mjs sends the generated one).
import { test, expect } from '@playwright/test';
import { open } from './helpers.mjs';

test('HTML carries the generated policy', async ({ page }) => {
  const response = await page.goto('/');
  const csp = response.headers()['content-security-policy'];
  expect(csp).toContain("default-src 'none'");
  expect(csp).toContain("script-src 'self' 'sha256-");
  expect(csp).not.toContain('unsafe-eval');
});

test('no policy violation and no console error while using every kind of control', async ({ page }) => {
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => { (window.__csp ||= []).push(`${e.violatedDirective} ${e.blockedURI}`); });
  });
  await open(page, { reducedMotion: false });
  await page.locator('.seg button').first().click(); // theme
  await page.locator('#builder-ctl .filter', { hasText: 'grep redis' }).click(); // re-rendered markup with style attributes
  await page.getByRole('radio', { name: 'stack', exact: true }).click();
  await page.locator('#nvim .nvim-keys').getByRole('button', { name: /^dd/ }).click();
  await page.locator('#ctab-stack').click();
  const input = page.locator('#shell-input');
  for (const cmd of ['whoami', 'nishant --version', 'sl', 'rm -rf /']) { await input.fill(cmd); await input.press('Enter'); }
  await page.waitForTimeout(1300); // the crumble ends
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => window.__csp || [])).toEqual([]);
  expect(problems).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-js'))).toBe(true);
  expect(await page.evaluate(() => document.fonts.check("14px 'JetBrains Mono'"))).toBe(true);
});
