// Interactive states stay accessible (axe, WCAG 2.x AA, both themes, both sizes), nothing
// overflows the phone, and scrolling respects reduced motion.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { open, SIZES, THEMES } from './helpers.mjs';
import { projects } from './content.mjs';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const audit = async (page, label) => {
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`), label).toEqual([]);
};

// Puts every section into a non-default state, one after the other, and audits after each.
async function exercise(page, label) {
  await page.locator('#builder-ctl .filter', { hasText: 'grep redis' }).click();
  await audit(page, `${label}: filter chain`);
  await page.locator('#builder-ctl .filter', { hasText: 'wc -l' }).click();
  await audit(page, `${label}: wc`);
  await page.locator('#builder-ctl .filter', { hasText: 'wc -l' }).click();
  await page.locator('#builder-ctl .filter', { hasText: 'grep fastapi' }).click();
  await page.locator('#builder-ctl .filter', { hasText: 'grep status=active' }).click();
  await audit(page, `${label}: empty result`);
  for (const s of ['experience', 'stack', 'contact']) {
    await page.locator('#builder-ctl').getByRole('radio', { name: s, exact: true }).click();
    await audit(page, `${label}: source ${s}`);
  }
  await page.locator(`#ptab-${projects[3].slug}`).click();
  await audit(page, `${label}: project ${projects[3].slug}`);
  await page.locator('#ctab-decisions').click();
  await audit(page, `${label}: decisions command`);
  await page.locator('#ctab-projects').click();
  await page.locator('#cmd-projects .example').first().click();
  await audit(page, `${label}: example`);
  await page.locator('#nvim .nvim-keys').getByRole('button', { name: /^dd/ }).click();
  await audit(page, `${label}: editor error`);
  for (const tab of ['ssh', 'api']) {
    await page.locator('#nvim .nvim-tabs').getByRole('tab', { name: tab }).click();
    await audit(page, `${label}: editor error, ${tab} pane`);
  }
  await page.locator('#nvim .nvim-keys').getByRole('button', { name: /^u/ }).click();
  await page.locator('#nvim .nvim-keys').getByRole('button', { name: /^o/ }).click();
  await audit(page, `${label}: editor warning`);
  await page.getByRole('radio', { name: 'ssh(1)', exact: true }).click();
  await audit(page, `${label}: see also ssh`);
  await page.locator('.tty1-btns').getByRole('button', { name: 'sudo hire nishant' }).click();
  await audit(page, `${label}: shell output`);
  await page.locator('.ftr-mode').getByRole('radio', { name: /^terminal/ }).click();
  await audit(page, `${label}: footer terminal box`);
}

for (const theme of THEMES) {
  for (const [name, size] of Object.entries(SIZES)) {
    test(`axe: every interactive state, ${name}, ${theme}`, async ({ page }) => {
      await page.setViewportSize(size);
      await open(page, { theme });
      await exercise(page, `${name}/${theme}`);
    });
  }
}

test('phone: after every state the page does not scroll sideways', async ({ page }) => {
  await page.setViewportSize(SIZES.phone);
  await open(page);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBe(0);
  await page.locator('#nvim .nvim-keys').getByRole('button', { name: /^dd/ }).click();
  expect(await overflow()).toBe(0);
  await page.locator('#nvim .nvim-keys').getByRole('button', { name: /^o/ }).click();
  expect(await overflow()).toBe(0);
  await page.locator('.ftr-mode').getByRole('radio', { name: /^ssh/ }).click();
  expect(await overflow()).toBe(0);
  await page.locator('#builder-ctl .filter', { hasText: 'grep redis' }).click();
  await page.locator('#builder-ctl .filter', { hasText: 'sort --by name' }).click();
  await page.locator('#builder-ctl .filter', { hasText: 'head -n 2' }).click();
  expect(await overflow()).toBe(0);
});

test('phone: taps work (filter chip, project tab, command tab, editor key)', async ({ browser }) => {
  const context = await browser.newContext({ ...SIZES.phone && { viewport: SIZES.phone }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await open(page);
  await page.locator('#builder-ctl .filter', { hasText: 'grep redis' }).tap();
  await expect(page.locator('#stdout .out-head b:visible')).toHaveText('nishant projects | grep redis');
  await page.locator(`#ptab-${projects[2].slug}`).tap();
  await expect(page.locator(`#project-${projects[2].slug}`)).toBeVisible();
  await page.locator('#ctab-stack').tap();
  await expect(page.locator('#cmd-stack')).toBeVisible();
  await page.locator('#nvim .nvim-keys').getByRole('button', { name: /^j/ }).tap();
  await expect(page.locator('#nvim .nvim-buf button.cursor')).toContainText('"summary"');
  await context.close();
});

test('reduced motion: scrolling is instant; without the preference it animates to the same place', async ({ page }) => {
  await open(page, { reducedMotion: true });
  await page.getByRole('link', { name: 'browse the files' }).click();
  const instant = await page.evaluate(() => document.getElementById('files').getBoundingClientRect().top);
  expect(Math.abs(instant - 72)).toBeLessThan(90);

  const page2 = await page.context().newPage();
  await open(page2, { reducedMotion: false });
  await page2.getByRole('link', { name: 'browse the files' }).click();
  await expect.poll(() => page2.evaluate(() => Math.abs(document.getElementById('files').getBoundingClientRect().top - 72)), { timeout: 5000 }).toBeLessThan(90);
});
