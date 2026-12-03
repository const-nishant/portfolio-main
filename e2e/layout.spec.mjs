import { test, expect } from '@playwright/test';
import { open, SIZES } from './helpers.mjs';

test('desktop: section min-height is the viewport minus the header (no hard-coded 739px)', async ({ page }) => {
  await page.setViewportSize(SIZES.desktop);
  await open(page);
  const { header, token, sections } = await page.evaluate(() => ({
    header: document.querySelector('.hdr').getBoundingClientRect().height,
    token: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')),
    sections: [...document.querySelectorAll('.m-sec')].map((s) => ({ id: s.id, min: parseFloat(getComputedStyle(s).minHeight) })),
  }));
  expect(header).toBe(token); // keeps --header-h honest
  for (const s of sections) expect(s.min, s.id).toBe(800 - token);
});

test('phone: sections have no min-height and nothing overflows horizontally', async ({ page }) => {
  await page.setViewportSize(SIZES.phone);
  await open(page);
  const { mins, overflow } = await page.evaluate(() => ({
    mins: [...document.querySelectorAll('.m-sec')].map((s) => parseFloat(getComputedStyle(s).minHeight)),
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }));
  expect(mins.every((m) => m === 0)).toBe(true);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('phone: the design\'s m-* rules apply (stats are 2 columns, wrapper padding 18px)', async ({ page }) => {
  await page.setViewportSize(SIZES.phone);
  await open(page);
  const r = await page.evaluate(() => ({
    cols: getComputedStyle(document.querySelector('.m-stats')).gridTemplateColumns.split(' ').length,
    pad: getComputedStyle(document.querySelector('.m-wrap')).paddingLeft,
    statN: getComputedStyle(document.querySelector('.stat .n')).fontSize,
    statP: getComputedStyle(document.querySelector('.stat .p')).fontSize,
    dl: getComputedStyle(document.querySelector('.m-dl')).gridTemplateColumns.split(' ').length,
  }));
  expect(r).toEqual({ cols: 2, pad: '18px', statN: '36px', statP: '10px', dl: 1 });
});

test('all eight sections, the header and the footer are present', async ({ page }) => {
  await open(page);
  for (const id of ['name', 'synopsis', 'description', 'projects', 'commands', 'files', 'see-also', 'bugs']) await expect(page.locator(`main section#${id}`)).toHaveCount(1);
  await expect(page.locator('header.hdr')).toHaveCount(1);
  await expect(page.locator('footer.ftr')).toHaveCount(1);
  await expect(page.locator('h1')).toHaveCount(1);
});

test('reduced motion stops the cursor and typing animations', async ({ page }) => {
  await open(page, { reducedMotion: true });
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.cur')).animationName)).toBe('none');
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.type')).animationName)).toBe('none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.cur')).animationName)).toBe('blink');
});
