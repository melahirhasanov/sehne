import { defineConfig } from '@playwright/test';

/** Əsas yolların testləri. Əvvəl `npx pnpm build`, sonra `npx pnpm e2e`. */
export default defineConfig({
  testDir: 'e2e',
  outputDir: '.data/e2e-results',
  fullyParallel: true,
  workers: 3,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3100',
    // Windows-da hazır Edge işləyir, ayrıca brauzer yükləmək lazım olmur.
    channel: process.platform === 'win32' ? 'msedge' : undefined,
    locale: 'az',
    contextOptions: { reducedMotion: 'reduce' },
    trace: 'retain-on-failure',
  },
  webServer: { command: 'node e2e/serve.mjs', url: 'http://localhost:3100/api/v1/health', timeout: 90_000, reuseExistingServer: !process.env.CI, stdout: 'ignore', stderr: 'pipe' },
});
