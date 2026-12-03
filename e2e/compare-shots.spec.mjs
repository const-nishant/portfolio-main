// Screenshots taken under the same conditions as design/shots/ (see its README):
// 1280 wide with the mock's 739px section height (header var forced to 61px),
// and 390 wide for the phone. Written to review/compare/ (not committed).
import { test } from '@playwright/test';
import { open, THEMES } from './helpers.mjs';

for (const theme of THEMES) {
  test(`compare desktop ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, { theme });
    await page.addStyleTag({ content: ':root{--header-h:61px}' });
    await page.screenshot({ path: `review/compare/desktop-1280-${theme}.png`, fullPage: true });
  });
  test(`compare phone ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, { theme });
    await page.screenshot({ path: `review/compare/phone-390-${theme}.png`, fullPage: true });
  });
}
