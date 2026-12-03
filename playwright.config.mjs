import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT || 4321);

// Tests run against the built site (npm run build) served by `astro preview`.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${port}`, ...devices['Desktop Chrome'] },
  // Hinting off gives fractional glyph advances like the design's capture (and macOS/Windows
  // browsers); with Linux headless defaults every advance is rounded to whole pixels and `ch` units shift.
  projects: [{ name: 'chromium', use: { browserName: 'chromium', launchOptions: { args: ['--font-render-hinting=none'] } } }],
  webServer: {
    command: `npm run build && node e2e/serve.mjs ${port}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
