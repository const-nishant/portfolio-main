// Full-page screenshots for review against design/shots/. Written to
// review/phase2/ (not committed).
import { test } from '@playwright/test';
import { open, SIZES, THEMES } from './helpers.mjs';

for (const [size, viewport] of Object.entries(SIZES)) {
  for (const theme of THEMES) {
    test(`screenshot ${size} ${theme}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await open(page, { theme });
      await page.screenshot({ path: `review/phase2/main-${viewport.width}-${theme}.png`, fullPage: true });
    });
  }
}
