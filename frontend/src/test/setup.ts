// Global test setup for Vitest + jsdom.
import '@testing-library/jest-dom/vitest';
// IndexedDB for the device database (Dexie); jsdom has none.
import 'fake-indexeddb/auto';

import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';

import { i18nReady } from '@/app/i18n';
import { resetMockAuth } from '@/mocks/handlers';
import { server } from '@/mocks/node';

// English strings are loaded before any test renders (the app waits for them too, in main.tsx).
await i18nReady;

// The mock API answers every request; anything it does not know about fails the test.
beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  resetMockAuth();
  localStorage.clear();
});
afterAll(() => {
  server.close();
});

// jsdom lacks these browser APIs; Mantine (and our touch-mode detection) call them on mount.
// Default: a fine pointer (mouse) and no media query matches. Tests that need touch override it.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  configurable: true,
  value: (query: string): MediaQueryList => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }),
});

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
window.ResizeObserver = ResizeObserverStub;

window.HTMLElement.prototype.scrollIntoView = function scrollIntoView(): void {};

// Mantine's auto-growing Textarea listens for web fonts loading; jsdom has no FontFaceSet.
Object.defineProperty(document, 'fonts', {
  configurable: true,
  value: {
    ready: Promise.resolve(),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  },
});
