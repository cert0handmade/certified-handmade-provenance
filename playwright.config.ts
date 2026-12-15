import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  timeout: 60_000,
  // Two workers share a 2-core runner, so a modal that mounts after an IndexedDB
  // write can take well over Playwright's 5s default on the second browser
  // context. 15s still fails a genuinely broken flow, without flaking on load.
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
  },
  projects: [
    ...(process.env.CHM_TEST_FIREFOX === '1' ? [{
      name: 'gallery-firefox',
      testMatch: '**/collectGallery.spec.ts',
      use: { ...devices['Desktop Firefox'] },
    }] : []),
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-chromium',
      use: { ...devices['Pixel 7'] },
    },
  ],
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
});
