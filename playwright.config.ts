// Playwright: visual comparison with the design (e2e/visual) and Game Lab auto-play (e2e/games).
// The dev server is started automatically (or reused if already running on 5173).
import { defineConfig } from '@playwright/test';

const PORT = Number(process.env.BCQ_E2E_PORT ?? 5173);

export default defineConfig({
  testDir: 'e2e',
  testIgnore: ['flows/**'], // player flows need the API: playwright.flows.config.ts (npm run e2e:flows)
  timeout: 60_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    locale: 'th-TH',
    timezoneId: 'Asia/Bangkok',
  },
  webServer: {
    command: `npm run dev -w frontend -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/lab`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
