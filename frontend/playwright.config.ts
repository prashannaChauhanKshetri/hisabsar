import { defineConfig, devices } from '@playwright/test';

// The shop is chosen by subdomain, so tests use femina.localhost (Chromium resolves *.localhost to
// 127.0.0.1 without any hosts-file change).
const BASE_URL = 'http://femina.localhost:5173';

// Plan §12.14 / §24: 1440×900 light and dark, a 1366×768 laptop, and a 1024×768 touch tablet and a
// 390×844 phone, each light and dark: 7 devices.
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['github'], ['html', { open: 'never' }]] : 'list',
  // 10 s, not Playwright's 5: tests run against the real API, and a full run on every device keeps
  // it busy while the local database grows with each run. Saves and reports then take longer than
  // 5 s, and a test would fail while the app is still answering (3D).
  expect: { timeout: 10_000 },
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
    // Dark twins of the touch devices (3D): the counter tablet and phones are used in a dim shop
    // as often as a laptop is. Same checks; tests ask the device (touch, size), never its name.
    {
      name: 'tablet-touch-dark',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1024, height: 768 },
        isMobile: true,
        hasTouch: true,
        colorScheme: 'dark',
      },
    },
    {
      name: 'phone-dark',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 3,
        colorScheme: 'dark',
      },
    },
  ],
  // The real app: Django on :8000 behind the Vite proxy, against a migrated and seeded database
  // (`make db-up migrate seed`; CI does the same). The mock API (MSW) stays for unit tests and for
  // `pnpm dev:mock`; end-to-end tests check what users will really get.
  webServer: [
    {
      command: 'cd ../backend && uv run python manage.py runserver 8000 --noreload',
      url: 'http://localhost:8000/api/v1/health',
      reuseExistingServer: !process.env['CI'],
      timeout: 60_000,
    },
    {
      command: 'pnpm dev',
      url: BASE_URL,
      reuseExistingServer: !process.env['CI'],
      timeout: 60_000,
    },
    // The built app: only it keeps its files on the device (offline.spec.ts).
    {
      command: 'pnpm build && pnpm preview',
      url: 'http://femina.localhost:4173',
      reuseExistingServer: !process.env['CI'],
      timeout: 60_000,
    },
  ],
});
