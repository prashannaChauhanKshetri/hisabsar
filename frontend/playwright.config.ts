import { defineConfig, devices } from '@playwright/test';

// The shop is chosen by subdomain, so tests use femina.localhost (Chromium resolves *.localhost to
// 127.0.0.1 without any hosts-file change).
const BASE_URL = 'http://femina.localhost:5173';
const REAL_API = process.env['E2E_API'] === 'real';

// Plan §12.14 / §24: 1440×900 light and dark, a 1366×768 laptop, a 1024×768 touch tablet, a 390×844 phone.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: BASE_URL,
    locale: 'en-US',
    // Device clock in UTC on purpose: the app must still show Nepal dates (ADR 0008).
    timezoneId: 'UTC',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop-light',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        colorScheme: 'light',
      },
    },
    {
      name: 'desktop-dark',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        colorScheme: 'dark',
      },
    },
    {
      name: 'laptop-1366',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } },
    },
    {
      // isMobile + hasTouch make Chromium report (pointer: coarse), so touch mode turns on by itself.
      name: 'tablet-touch',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1024, height: 768 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: 'phone',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 3,
      },
    },
  ],
  // Default: the mock API (MSW). E2E_API=real (`make e2e-api`): Django on :8000 behind the Vite
  // proxy, against the seeded dev database. One device project only: all projects log in as the
  // same owner from the same IP, so their wrong-password tests would trip the real 5-failure lockout.
  webServer: REAL_API
    ? [
        {
          command: 'cd ../backend && uv run python manage.py runserver 8000 --noreload',
          url: 'http://localhost:8000/api/v1/health',
          reuseExistingServer: !process.env['CI'],
          timeout: 60_000,
        },
        {
          command: 'pnpm dev:api',
          url: BASE_URL,
          reuseExistingServer: false,
          timeout: 60_000,
        },
      ]
    : {
        command: 'pnpm dev',
        url: BASE_URL,
        reuseExistingServer: !process.env['CI'],
        timeout: 60_000,
      },
});
