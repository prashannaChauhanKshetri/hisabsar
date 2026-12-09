// Phase 3B, plan §12.14 and ADR 0017: the JavaScript a first screen needs, gzipped, at most 350 KB.
// Measured on the built app, as production serves it: every script the page asks for until the
// network is quiet (the screen's own chunks included), gzipped as Caddy will send it. Loads started
// on purpose after the screen is up are listed in AFTER_THE_SCREEN and not counted.

import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { gzipSync } from 'node:zlib';

import { expect, test, type Page } from '@playwright/test';

import { chooseCounter, logIn } from './helpers';

const BUDGET_KB = 350;

/** Fetched after the screen is up, on purpose: Sell readies the camera decoder for offline use. */
const AFTER_THE_SCREEN = [/^\/assets\/barcode-reader-/];
const DIST = fileURLToPath(new URL('../../dist', import.meta.url));

const BASE_URL = 'http://femina.localhost:4173';
test.use({ baseURL: BASE_URL });

/** Every same-origin script the page loads from now on, by path. */
function watchScripts(page: Page): Set<string> {
  const paths = new Set<string>();
  page.on('request', (request) => {
    const url = new URL(request.url());
    const later = AFTER_THE_SCREEN.some((pattern) => pattern.test(url.pathname));
    if (request.resourceType() === 'script' && url.port === '4173' && !later) {
      paths.add(url.pathname);
    }
  });
  return paths;
}

function gzippedKb(paths: Iterable<string>): number {
  let bytes = 0;
  for (const path of paths) bytes += gzipSync(readFileSync(DIST + path)).length;
  return Math.round(bytes / 1024);
}

async function measure(page: Page, path: string, ready: () => Promise<void>): Promise<number> {
  const scripts = watchScripts(page);
  await page.goto(path);
  await ready();
  await page.waitForLoadState('networkidle');
  const kb = gzippedKb(scripts);
  test.info().annotations.push({ type: 'JavaScript', description: `${path}: ${kb} KB gzipped` });
  return kb;
}

test('each first screen needs at most 350 KB of JavaScript', async ({ browser }) => {
  test.skip(test.info().project.name !== 'phone', 'the files do not depend on the screen');
  test.slow();

  // Log in and choose the counter once; each screen then opens in a new context that has only the
  // cookies and settings, with an empty cache and no service worker: a first visit.
  const setup = await browser.newContext({ baseURL: BASE_URL });
  const page = await setup.newPage();
  await logIn(page);
  await chooseCounter(page);
  const signedIn = await setup.storageState();
  await setup.close();

  const main = (p: Page) => p.getByRole('main');
  const screens: [string, (p: Page) => Promise<void>][] = [
    ['/login', (p) => expect(p.getByRole('button', { name: 'Sign in' })).toBeVisible()],
    ['/', (p) => expect(main(p).getByRole('heading', { name: 'Home' })).toBeVisible()],
    ['/sell', (p) => expect(p.getByRole('searchbox', { name: 'Find an item' })).toBeVisible()],
    ['/reports', (p) => expect(main(p).getByRole('heading', { name: 'Reports' })).toBeVisible()],
  ];

  const kb: Record<string, number> = {};
  for (const [path, check] of screens) {
    const context = await browser.newContext({
      baseURL: BASE_URL,
      serviceWorkers: 'block',
      storageState: path === '/login' ? undefined : signedIn,
    });
    const screen = await context.newPage();
    kb[path] = await measure(screen, path, () => check(screen));
    await context.close();
  }
  console.log('JavaScript needed, gzipped (KB):', kb);
  for (const [path, size] of Object.entries(kb)) expect(size, path).toBeLessThanOrEqual(BUDGET_KB);
});
