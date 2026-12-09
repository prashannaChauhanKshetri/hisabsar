import { expect, test, type Page } from '@playwright/test';

import {
  chooseCounter,
  controlsBelowTouchSize,
  expectNoSeriousA11yIssues,
  isTouch,
  logIn,
  screenshot,
} from './helpers';

/** A product of the demo shop with its first variant, as the products API gives them. */
async function someVariant(page: Page) {
  const response = await page.request.get('/api/v1/products');
  const { results } = (await response.json()) as {
    results: { name: string; variants: { barcode: string; size: string }[] }[];
  };
  const product = results.find((p) => p.variants.length > 0);
  const variant = product?.variants[0];
  if (!product || !variant) throw new Error('The demo shop has no products');
  return { name: product.name, barcode: variant.barcode };
}

/** Everything in the print sheet that runs past the 72 mm the bill printer reaches. */
async function cutOff(page: Page) {
  return page.locator('[data-print-root]').evaluate((root) => {
    const right = root.querySelector('hr')?.getBoundingClientRect().right ?? 0;
    return [...root.querySelectorAll('td, th, div > div')]
      .filter((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect().right > right + 0.5;
      })
      .map((el) => el.textContent);
  });
}

test('hardware test: a scan is found and told apart from typing; test bill and label print', async ({
  page,
}) => {
  test.slow(); // waits for the device's copy of the catalog
  await logIn(page);
  await chooseCounter(page);
  const { name, barcode } = await someVariant(page);
  // Sell fills the device's copy of the catalog, which the scan test reads.
  await page.goto('/sell');
  await page.getByRole('searchbox', { name: 'Find an item' }).fill(barcode.slice(0, 4));
  await page.goto('/settings?section=hardware');
  await expect(page.getByRole('heading', { name: 'Hardware test' })).toBeVisible();
  await page.evaluate(() => {
    window.print = () => undefined; // a real print dialog would block the test
  });

  const box = page.getByRole('textbox', { name: 'Barcode' });
  const result = page.getByRole('main').getByRole('status');
  // Retried until one try is both found and fast enough: on a busy machine Playwright's keys can
  // come slower than a scanner's (35 ms a key), and the app then rightly says "Typed".
  await expect
    .poll(
      async () => {
        await box.fill('');
        await box.pressSequentially(barcode); // as fast as a scanner
        await box.press('Enter');
        const text = (await result.textContent()) ?? '';
        return text.includes(name) && text.includes('Scanner');
      },
      { timeout: 30_000 },
    )
    .toBe(true);

  await box.pressSequentially('99999999', { delay: 120 }); // a person typing
  await box.press('Enter');
  await expect(result).toContainText('Typed');
  await expect(result).toContainText('99999999 is not in this device’s catalog.');
  await screenshot(page, 'hardware');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  await page.getByRole('button', { name: 'Print test bill' }).click();
  await page.emulateMedia({ media: 'print' });
  const sheet = page.locator('[data-print-root]');
  await expect(sheet).toContainText('Test print, not a bill');
  await expect(sheet).toContainText('Embroidered georgette kurtha set');
  await expect(sheet).toContainText('Change');
  expect(await cutOff(page)).toEqual([]);
  await sheet.screenshot({
    path: `tests/e2e/screenshots/${test.info().project.name}/hardware-bill-80mm.png`,
  });
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(sheet).toHaveCount(0);

  await page.getByRole('button', { name: 'Print a test label' }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(sheet.locator('svg[role=img]')).toHaveCount(1);
  await page.emulateMedia({ media: 'screen' });
});
