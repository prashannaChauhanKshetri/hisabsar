import { defineConfig, mergeConfig } from 'vitest/config';

import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}', 'eslint/**/*.test.js'],
      // Nepal time for every test, so "today" and BS day boundaries never depend on the CI machine.
      env: { TZ: 'Asia/Kathmandu' },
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
