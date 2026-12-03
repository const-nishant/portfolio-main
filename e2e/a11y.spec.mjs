import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { open, SIZES, THEMES } from './helpers.mjs';

for (const [size, viewport] of Object.entries(SIZES)) {
  for (const theme of THEMES) {
    test(`axe: no WCAG 2.2 AA violations (${size}, ${theme})`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await open(page, { theme });
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
    });
  }
}

test('keyboard focus is visible on a selected pill (outline differs from the page background)', async ({ page }) => {
  await open(page, { theme: 'dark' });
  const pill = page.locator('.pill[aria-checked="true"]').first();
  await pill.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const info = await pill.evaluate((el) => {
    const s = getComputedStyle(el);
    return { outlineColor: s.outlineColor, outlineWidth: s.outlineWidth, outlineStyle: s.outlineStyle, bg: getComputedStyle(document.querySelector('.page')).backgroundColor, text: s.color, fill: s.backgroundColor };
  });
  expect(info.outlineStyle).toBe('solid');
  expect(parseFloat(info.outlineWidth)).toBeGreaterThanOrEqual(2);
  expect(info.outlineColor).not.toBe(info.bg); // the design's currentColor was the page colour here
});

test('every interactive control is reachable and has a visible focus outline', async ({ page }) => {
  for (const theme of ['dark', 'light']) {
    await open(page, { theme });
    const bad = await page.evaluate(async () => {
      const out = [];
      const els = [...document.querySelectorAll('a[href], button, [tabindex="0"]')].filter((e) => e.offsetParent !== null && !e.closest('[hidden]'));
      for (const el of els) {
        el.focus({ focusVisible: true });
        const s = getComputedStyle(el);
        if (document.activeElement !== el) { out.push(`not focusable: ${el.outerHTML.slice(0, 60)}`); continue; }
        if (s.outlineStyle === 'none' || parseFloat(s.outlineWidth) < 2) out.push(`no outline: ${el.outerHTML.slice(0, 60)}`);
      }
      return out;
    });
    expect(bad, theme).toEqual([]);
  }
});
