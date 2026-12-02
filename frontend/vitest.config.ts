import { defineConfig, mergeConfig } from 'vitest/config';

import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      // The shop comes from the subdomain, so tests run on Femina's dev address.
      environmentOptions: { jsdom: { url: 'http://femina.localhost:5173/' } },
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}', 'eslint/**/*.test.js'],
      // Deliberately NOT Nepal time: app code must compute Nepal dates itself (ADR 0008). Running tests
      // in UTC means a forgotten time-zone conversion fails here instead of on a customer's device.
      env: { TZ: 'UTC' },
      css: false,
      coverage: {
        provider: 'v8',
        include: ['src/features/**', 'src/lib/**'],
        exclude: ['**/*.test.*', '**/*.stories.*'],
        // Plan §13: 70% on features + lib.
        thresholds: { lines: 70, functions: 70, branches: 70, statements: 70 },
      },
    },
  }),
);
