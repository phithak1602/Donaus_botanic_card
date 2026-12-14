// Playwright: player flows end to end (docs/03-flows.md) against a real API + MySQL database.
// Starts its own API (port 4011, database botanic_card_quest_e2e, mock SMS + payment) and its own Vite
// dev server (port 5174) proxying /api to it, so it never touches the dev database or the dev servers.
//   npm run e2e:flows
import { defineConfig } from '@playwright/test';

const WEB = Number(process.env.BCQ_FLOWS_WEB_PORT ?? 5174);
const API = Number(process.env.BCQ_FLOWS_API_PORT ?? 4011);
export const E2E_DB = process.env.BCQ_FLOWS_DB ?? 'botanic_card_quest_e2e';

export default defineConfig({
  testDir: 'e2e/flows',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  // the API reads settings once at start: prepare-db.ts (in its command below) opens the park all day first
  globalTeardown: './e2e/flows/teardown.ts',
  use: {
    baseURL: `http://localhost:${WEB}`,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    locale: 'th-TH',
    timezoneId: 'Asia/Bangkok',
    // the pages pulse their big buttons forever; with the app's reduced-motion mode (base.css) Playwright can
    // see them as stable and click them
    reducedMotion: 'reduce',
  },
  webServer: [
    {
      command: 'npx tsx e2e/flows/prepare-db.ts && npx tsx backend/src/index.ts',
      url: `http://localhost:${API}/api/health`,
      reuseExistingServer: process.env.BCQ_FLOWS_REUSE === '1', // 1 = servers already started by hand (faster reruns)
      timeout: 120_000,
      env: {
        NODE_ENV: 'development',
        HOST: '127.0.0.1',
        PORT: String(API),
        DB_NAME: E2E_DB,
        PUBLIC_BASE_URL: `http://localhost:${WEB}`,
        CORS_ORIGINS: `http://localhost:${WEB}`,
        SMS_PROVIDER: 'mock',
        PAYMENT_PROVIDER: 'mock',
        BCQ_DISABLE_RATE_LIMIT: '1',
        BCQ_DISABLE_JOBS: '1',
        LOG_LEVEL: 'warn',
      },
    },
    {
      command: `npm run dev -w frontend -- --port ${WEB} --strictPort --bypass-lock`,
      url: `http://localhost:${WEB}/`,
      reuseExistingServer: process.env.BCQ_FLOWS_REUSE === '1', // 1 = servers already started by hand (faster reruns)
      timeout: 120_000,
      env: { VITE_DEV_API: `http://localhost:${API}` },
    },
  ],
});
