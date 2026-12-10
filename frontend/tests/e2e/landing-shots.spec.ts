// Screenshots for the landing page (site/) and the README, from the made-up shop "Kurtha Ghar".
// Not a test: skipped unless SHOTS=1. Make the shop first (local only):
//   manage.py seed_demo --slug showcase --name "Kurtha Ghar" --owner-email owner@showcase.test
//     --owner-name "Sita Sharma" && manage.py seed_sample --slug showcase
//   SHOTS=1 pnpm exec playwright test landing-shots --project=desktop-light --project=phone

import { fileURLToPath } from 'node:url';

import { expect, test, type Page } from '@playwright/test';

import { isPhone } from './helpers';

const SHOP = 'http://showcase.localhost:5173';
const OUT = fileURLToPath(new URL('../../../site/img/', import.meta.url));

test.skip(!process.env['SHOTS'], 'landing page screenshots: SHOTS=1');

async function shot(page: Page, name: string) {
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${OUT}${name}${isPhone() ? '-phone' : ''}.png` });
}

test('landing page screenshots', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto(`${SHOP}/login`);
  await page.getByLabel(/^Email/).fill('owner@showcase.test');
  await page.getByLabel(/^Password/).fill('femina-demo-2083');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((url) => url.pathname !== '/login');

  await page.goto(`${SHOP}/`);
  await expect(page.getByText('Latest bills')).toBeVisible();
  await shot(page, 'home');

  await page.goto(`${SHOP}/settings?section=device`);
  await page.getByPlaceholder('Choose a counter').click();
  await page.getByRole('option', { name: /^R1 · / }).click();
  await page.goto(`${SHOP}/sell`);
  // Two pieces in the cart: a tile with several sizes opens the size and colour picker.
  const tiles = page.getByRole('main').getByRole('button', { name: /NPR/ });
  for (const i of [0, 2]) {
    await tiles.nth(i).click();
    const pick = page.getByRole('button', { name: /^Add .* in stock$/ }).first();
    if (await pick.isVisible({ timeout: 2000 }).catch(() => false)) await pick.click();
  }
  await expect(page.getByRole('dialog')).toBeHidden();
  if (isPhone()) await page.getByRole('button', { name: /· Pay$/ }).click();
  await shot(page, 'sell');

  if (!isPhone()) {
    await page.goto(`${SHOP}/cash`);
    await page.waitForLoadState('networkidle');
    await shot(page, 'cash');
    await page.goto(`${SHOP}/bills`);
    await shot(page, 'bills');
    await page.goto(`${SHOP}/stock`);
    await shot(page, 'stock');

    // The online catalog: on, and the first six designs shown.
    await page.goto(`${SHOP}/catalog`);
    const settings = page.getByRole('form', { name: 'Settings' });
    const on = settings.getByRole('switch', { name: 'Catalog is on' });
    if (!(await on.isChecked())) {
      await on.check();
      await settings.getByRole('textbox', { name: 'WhatsApp number' }).fill('985-8021234');
      await settings.getByRole('button', { name: 'Save settings' }).click();
      const products = page.getByRole('region', { name: 'Products' });
      const tracks = products.locator('label').filter({ has: page.getByRole('switch') });
      for (let i = 0; i < 6; i += 1) {
        await tracks.nth(i).click();
        await expect(products.getByRole('switch').nth(i)).toBeChecked();
      }
    }
  } else {
    await page.goto(`${SHOP}/shop`);
    await shot(page, 'shop');
    await page.locator('.tile a').first().click();
    await page.getByRole('main').locator('a.opt').first().click();
    await shot(page, 'shop-product');
  }
});
