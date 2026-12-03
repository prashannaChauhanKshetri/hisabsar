import { expect, test, type Page } from '@playwright/test';

import { logIn } from './helpers';

/** Rows in one table of the device database ('hisabsar' in IndexedDB), read in the page. */
function countRows(page: Page, table: string): Promise<number> {
  return page.evaluate(
    (name) =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('hisabsar');
        open.onerror = () => {
          reject(new Error('cannot open the device database'));
        };
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains(name)) {
            db.close();
            resolve(0);
            return;
          }
          const count = db.transaction(name).objectStore(name).count();
          count.onsuccess = () => {
            db.close();
            resolve(count.result);
          };
        };
      }),
    table,
  );
}

test('once this device is a counter, it keeps its own copy of the catalog', async ({ page }) => {
  await logIn(page, '/settings?section=device');
  await page.getByPlaceholder('Choose a counter').click();
  await page.getByRole('option', { name: /^R1 · / }).click();

  // The first pull runs at once; the demo shop's categories, products and variants arrive.
  await expect.poll(() => countRows(page, 'categories'), { timeout: 15_000 }).toBeGreaterThan(0);
  await expect.poll(() => countRows(page, 'variants')).toBeGreaterThan(0);
  expect(await countRows(page, 'meta')).toBe(2); // the shop's bill settings and the cursor
  // Nothing waiting: the badge says all is synced.
  await expect(page.getByRole('status').filter({ hasText: 'Online' })).toHaveCount(1);
});
