import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_WORKER_PORT || 8788);

// The built site behind the real Worker, run by `wrangler dev` (workerd, local assets, HTTPS with a throw-away
// certificate). It is Cloudflare's runtime but not Cloudflare's edge: zone settings such as "Always Use HTTPS"
// and plain-HTTP delivery cannot be tested here (see docs/deploy.md).
export default defineConfig({
  testDir: 'e2e-worker',
  reporter: [['list']],
  use: { baseURL: `https://127.0.0.1:${port}`, ignoreHTTPSErrors: true, ...devices['Desktop Chrome'] },
  projects: [{ name: 'worker', use: { browserName: 'chromium' } }],
  webServer: {
    command: `npm run build && npx wrangler dev --port ${port} --ip 127.0.0.1 --local-protocol https`,
    url: `https://127.0.0.1:${port}/projects`,
    ignoreHTTPSErrors: true,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
