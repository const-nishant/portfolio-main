export const SIZES = { desktop: { width: 1280, height: 800 }, phone: { width: 375, height: 812 } };
export const THEMES = ['dark', 'light'];

// Opens the page with a saved theme choice and fonts loaded.
export async function open(page, { theme = 'dark', reducedMotion = true } = {}) {
  await page.emulateMedia({ reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
  await page.addInitScript((t) => { try { localStorage.setItem('theme', t); } catch (e) {} }, theme);
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
}
