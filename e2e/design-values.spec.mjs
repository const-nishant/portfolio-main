// Spot checks of computed styles against values written in design/Main.dc.html
// (inline styles and the @media block). Each row cites the design's declaration.
import { test, expect } from '@playwright/test';
import { open, SIZES } from './helpers.mjs';

const px = (n) => `${n}px`;

// [selector, property, expected, design source]
const desktop = [
  ['h1', 'fontSize', px(128), 'clamp(48px,10vw,132px) at 1280'],
  ['h1', 'fontWeight', '800', 'font:800'],
  ['h1', 'letterSpacing', px(-6.4), 'letter-spacing:-.05em'],
  ['h1', 'lineHeight', px(117.76), 'line-height .92'],
  ['.tagline', 'fontSize', px(30), 'clamp(22px,2.4vw,30px)'],
  ['.tagline', 'maxWidth', px(30 * 28), 'max-width:28em'],
  ['.stat', 'paddingTop', px(18), 'padding:18px'],
  ['.stat .n', 'fontSize', px(44), 'font:800 44px/1'],
  ['.stat .l', 'fontSize', px(16), 'font-size:16px'],
  ['.stat .p', 'fontSize', px(11), 'font:11px'],
  ['.ask', 'paddingLeft', px(18), 'padding:16px 18px'],
  ['.ask .a', 'fontSize', px(20), 'font-size:20px'],
  ['.cta', 'minHeight', px(44), 'min-height:44px'],
  ['.nvim-buf .num', 'boxSizing', 'content-box', 'no global border-box in the design: width:3ch + padding-right:1ch is 4ch wide'],
  ['.nvim-buf .num', 'width', '23.3906px', 'width:3ch at 13px mono'],
  ['.nvim-buf .num', 'paddingRight', px(7.8), 'padding-right:1ch at 13px mono'],
  ['.sec-h', 'fontSize', px(13), 'font:700 13px/1.6'],
  ['.sec-h', 'letterSpacing', px(1.04), 'letter-spacing:.08em'],
  ['.builder-top', 'fontSize', px(26), 'clamp(18px,2.2vw,26px)'],
  ['.builder-top', 'paddingTop', px(22), 'padding:22px'],
  ['.out', 'fontSize', px(14), 'font:14px/1.6'],
  ['.out-head', 'fontSize', px(12), 'font-size:12px'],
  ['.m-prow', 'minWidth', px(760), 'min-width:760px'],
  ['.m-erow', 'minWidth', px(640), 'min-width:640px'],
  ['.desc', 'fontSize', px(19), 'font-size:19px'],
  ['.desc', 'lineHeight', px(31.35), 'line-height 1.65'],
  ['.m-ptab', 'minHeight', px(56), 'min-height:56px'],
  ['.m-ehead h3', 'fontSize', px(40), 'clamp(28px,3.4vw,40px)'],
  ['.m-dl dt', 'paddingLeft', px(24), 'padding:14px 24px'],
  ['.m-dl dd', 'fontSize', px(17), 'font-size:17px'],
  ['.m-ctab', 'minHeight', px(44), 'min-height:44px'],
  ['.cmdpanel .h', 'fontSize', px(18), 'font:500 18px'],
  ['.nvim-buf button', 'minHeight', px(24), 'min-height:24px'],
  ['.nvim-buf button', 'fontSize', px(13), 'font:13px/1.75'],
  ['.nvim-keys button', 'minHeight', px(30), 'min-height:30px'],
  ['.linkcard', 'paddingTop', px(16), 'padding:16px 18px'],
  ['.tty1-hist', 'minHeight', px(150), 'min-height:150px'],
  ['.ftr', 'paddingTop', px(48), 'padding:48px 0 0'],
  ['.ftr .brand', 'fontSize', px(28), 'font:800 28px'],
  ['.ftr-big .word', 'fontSize', px(9.4 * 12.8), 'clamp(40px,9.4vw,124px)'],
  ['.ftr-big .exit', 'minHeight', px(44), 'min-height:44px'],
];

test('desktop computed styles match the design values', async ({ page }) => {
  await page.setViewportSize(SIZES.desktop);
  await open(page);
  const bad = [];
  for (const [sel, prop, want, src] of desktop) {
    const got = await page.locator(sel).first().evaluate((el, p) => getComputedStyle(el)[p], prop);
    const close = (a, b) => a === b || (a.endsWith('px') && b.endsWith('px') && Math.abs(parseFloat(a) - parseFloat(b)) < 0.6);
    if (!close(got, want)) bad.push(`${sel} ${prop}: got ${got}, design says ${want} (${src})`);
  }
  expect(bad).toEqual([]);
});

test('fonts: mono and serif families are the design\'s, and the woff2 files really load', async ({ page }) => {
  await open(page);
  const fams = await page.evaluate(() => ({
    body: getComputedStyle(document.querySelector('.page')).fontFamily,
    h1: getComputedStyle(document.querySelector('h1')).fontFamily,
    loaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family} ${f.weight} ${f.style}`),
  }));
  expect(fams.body).toContain('IBM Plex Serif');
  expect(fams.h1).toContain('JetBrains Mono');
  expect(fams.loaded.some((f) => f.includes('JetBrains Mono'))).toBe(true);
  expect(fams.loaded.some((f) => f.includes('IBM Plex Serif'))).toBe(true);
});

test('no request leaves the site (fonts are self-hosted)', async ({ page }) => {
  const external = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1')) external.push(r.url()); });
  await open(page);
  expect(external).toEqual([]);
});
