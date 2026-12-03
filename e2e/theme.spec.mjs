import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const theme = (page) => page.evaluate(() => document.documentElement.getAttribute('data-theme'));

test('no saved choice, system prefers light: light', async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: 'light' });
  const page = await ctx.newPage();
  await page.goto('/');
  expect(await theme(page)).toBe('light');
  await ctx.close();
});

test('no saved choice, system prefers dark: dark', async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: 'dark' });
  const page = await ctx.newPage();
  await page.goto('/');
  expect(await theme(page)).toBe('dark');
  await ctx.close();
});

// Browsers always report light or dark, so the dark fallback is for a browser without matchMedia.
test('no saved choice, no way to read the preference: dark', async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: 'light' });
  const page = await ctx.newPage();
  await page.addInitScript(() => { Object.defineProperty(window, 'matchMedia', { value: undefined }); });
  await page.goto('/');
  expect(await theme(page)).toBe('dark');
  await ctx.close();
});

test('a saved choice wins over the system preference', async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: 'light' });
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
  await page.goto('/');
  expect(await theme(page)).toBe('dark');
  await ctx.close();
});

test('a junk saved value is ignored', async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: 'light' });
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem('theme', 'purple'));
  await page.goto('/');
  expect(await theme(page)).toBe('light');
  await ctx.close();
});

test('the theme script is synchronous, in <head>, before <body> (so it runs before first paint)', async () => {
  const html = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'dist', 'index.html'), 'utf8');
  const head = html.slice(html.indexOf('<head'), html.indexOf('</head>'));
  const scripts = [...head.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => m[2].includes("setAttribute('data-theme'"));
  expect(scripts).toHaveLength(1);
  expect(scripts[0][1]).not.toMatch(/async|defer|module|src=/);
  expect(html.indexOf(scripts[0][0])).toBeLessThan(html.indexOf('<body'));
});

test('colours follow the theme', async ({ browser }) => {
  for (const [scheme, bg] of [['dark', 'rgb(11, 11, 12)'], ['light', 'rgb(255, 255, 255)']]) {
    const ctx = await browser.newContext({ colorScheme: scheme });
    const page = await ctx.newPage();
    await page.goto('/');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.page')).backgroundColor), scheme).toBe(bg);
    await ctx.close();
  }
});

test('the header switch changes and saves the theme, and marks the current one', async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: 'dark' });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.locator('[data-theme-btn="dark"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-theme-btn="light"]').click();
  expect(await theme(page)).toBe('light');
  expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('light');
  await page.reload();
  expect(await theme(page)).toBe('light');
  await expect(page.locator('[data-theme-btn="light"]')).toHaveAttribute('aria-pressed', 'true');
  await ctx.close();
});

test('without JavaScript the colours still follow prefers-color-scheme', async ({ browser }) => {
  for (const [scheme, bg] of [['light', 'rgb(255, 255, 255)'], ['dark', 'rgb(11, 11, 12)']]) {
    const ctx = await browser.newContext({ colorScheme: scheme, javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto('/');
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.page')).backgroundColor), scheme).toBe(bg);
    await ctx.close();
  }
});
