// One screenshot per section (and header/footer), for close review. Written to
// review/phase2/sections/ (not committed).
import { test } from '@playwright/test';
import { open, SIZES, THEMES } from './helpers.mjs';

const parts = ['header.hdr', '#name', '#synopsis', '#description', '#projects', '#commands', '#files', '#see-also', '#bugs', 'footer.ftr'];

for (const [size, viewport] of Object.entries(SIZES)) {
  for (const theme of THEMES) {
    test(`sections ${size} ${theme}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await open(page, { theme });
      await page.addStyleTag({ content: '.hdr{position:static!important}' }); // the sticky header would cover the crops
      for (const sel of parts) {
        await page.locator(sel).first().screenshot({ path: `review/phase2/sections/${viewport.width}-${theme}-${sel.replace(/[^a-z-]/g, '')}.png` });
      }
    });
  }
}
