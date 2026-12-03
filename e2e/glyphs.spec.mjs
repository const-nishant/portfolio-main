// The arrows, marks and shapes render from the shipped fonts (not a system fallback):
// each used character is measured against the font that styles it, and every shipped face loads.
import { test, expect } from '@playwright/test';
import { open } from './helpers.mjs';

test('every shipped font face loads and no request leaves the site', async ({ page }) => {
  const external = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1')) external.push(r.url()); });
  await open(page);
  await page.evaluate(() => document.fonts.ready);
  const loaded = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}|${f.style}|${f.weight}`));
  expect(loaded).toContain('JetBrains Mono|normal|400 800');
  expect(loaded.some((f) => f.startsWith('IBM Plex Serif|normal|400'))).toBe(true);
  expect(external).toEqual([]);
});

test('mono glyphs come from JetBrains Mono: each advances exactly 0.6em; the known-missing one does not', async ({ page }) => {
  await open(page);
  const widths = await page.evaluate(async () => {
    await document.fonts.load("14px 'JetBrains Mono'", '→');
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = "100px 'JetBrains Mono'";
    const w = (ch) => Math.round(ctx.measureText(ch).width * 100) / 100;
    const out = { a: w('a') };
    for (const ch of '→←↑↓↗✓●▶⌫│█✗·—⏎↵') out[ch] = w(ch);
    return out;
  });
  expect(widths.a).toBe(60);
  for (const ch of '→←↑↓↗✓●▶⌫│█✗·—⏎') expect(widths[ch], ch).toBe(60);
  // Negative control: U+21B5 is in neither font, so it falls back and its advance differs (the site no longer uses it).
  expect(widths['↵']).not.toBe(60);
});
