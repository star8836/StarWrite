import { defineConfig, devices } from '@playwright/test';

const edgeExecutable = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  globalSetup: './e2e/global-setup.ts',
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:3000',
    storageState: '.playwright/auth.json',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: edgeExecutable },
  },
  projects: [
    {
      name: 'desktop-edge',
      use: { ...devices['Desktop Edge'] },
    },
    {
      name: 'mobile-edge',
      use: { ...devices['Pixel 7'] },
    },
  ],
});
