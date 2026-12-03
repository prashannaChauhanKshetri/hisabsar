import { expect, test, type Page } from '@playwright/test';

import { controlsBelowTouchSize, expectNoSeriousA11yIssues, logIn, screenshot } from './helpers';

/** Black S (NPR 1,000, 2 in stock) and Black M (NPR 1,200, 1 in stock). */
async function createTwoSizeProduct(page: Page) {
  const code = `S-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const name = `Kurtha ${code}`;
  await page.goto('/products/new');
  await page.getByLabel(/^Design code/).fill(code);
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await page.getByText('S', { exact: true }).click();
  await page.getByText('M', { exact: true }).click();
  await page.getByText('Black', { exact: true }).click();
  await page.getByLabel('Price Black S').fill('1000');
  await page.getByLabel('Stock Black S').fill('2');
  await page.getByLabel('Price Black M').fill('1200');
  await page.getByLabel('Stock Black M').fill('1');
  await page.getByRole('button', { name: 'Save product' }).click();
  await expect(page).toHaveURL(/\/products$/);
  return { code, name };
}

async function chooseCounter(page: Page) {
  await page.goto('/settings?section=device');
  await page.getByPlaceholder('Choose a counter').click();
  await page.getByRole('option', { name: /^R1 · / }).click();
}

const isPhone = () => test.info().project.name === 'phone';
const isTouch = () => ['phone', 'tablet-touch'].includes(test.info().project.name);

test('without a counter, Sell says to choose one first', async ({ page }) => {
  await logIn(page, '/sell');
  await expect(
    page.getByRole('heading', { name: 'Choose this device’s counter first' }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Choose the counter' })).toBeVisible();
  await screenshot(page, 'sell-no-counter');
});

test('search, tap a product, pick size and colour, and build the bill', async ({ page }) => {
  test.slow(); // creates a product and waits for the device to pull it
  await logIn(page);
  const { code, name } = await createTwoSizeProduct(page);
  await chooseCounter(page);
  // The pull leaves out the last few seconds of changes (they may still be committing).
  await page.waitForTimeout(5_500);
  await page.goto('/sell');

  const search = page.getByRole('searchbox', { name: 'Find an item' });
  if (!isTouch()) await expect(search).toBeFocused();
  await expect(page.getByRole('heading', { name: 'The cart is empty' })).toBeVisible({
    visible: !isPhone(),
  });

  // An unknown barcode is said so, under the box.
  await search.fill('99999999');
  await search.press('Enter');
  await expect(page.getByText('No item has the barcode 99999999.')).toBeVisible();

  await search.fill(code);
  const tile = page.getByRole('button', { name: new RegExp(name) });
  await expect(tile).toBeVisible({ timeout: 15_000 });
  await screenshot(page, 'sell-catalog');
  await tile.click();

  const picker = page.getByRole('dialog', { name: new RegExp(name) });
  await expect(picker.getByRole('button', { name: /^Add S, Black\. 2 in stock/ })).toBeVisible();
  await screenshot(page, 'sell-picker');
  await picker.getByRole('button', { name: /^Add M, Black\. 1 in stock/ }).click();
  await expect(picker).toBeHidden();
  // Screen readers hear what was added and the new total.
  await expect(page.getByRole('status').filter({ hasText: /^Added/ })).toHaveText(
    `Added ${name}, M, Black. 1 item, NPR 1,200.`,
  );

  let cart = page.getByRole('region', { name: 'Cart' });
  if (isPhone()) {
    const bar = page.getByRole('button', { name: '1 item · NPR 1,200 · Pay' });
    await expect(bar).toBeVisible();
    await screenshot(page, 'sell-phone-bar');
    await bar.click();
    cart = page.getByRole('dialog', { name: 'Cart' });
  }

  // Selling past the recorded stock is allowed; the line only says so.
  await cart.getByRole('button', { name: `One more ${name}` }).click();
  await expect(cart.getByText('Stock: 1')).toBeVisible();
  await expect(cart.getByRole('button', { name: /^Pay NPR 2,400/ })).toBeVisible();

  // 10 % off the bill.
  await cart.getByRole('button', { name: 'Bill discount' }).click();
  const discount = page.getByRole('dialog').filter({ hasText: 'Bill discount' });
  await discount.getByText('%', { exact: true }).click();
  await discount.getByRole('textbox', { name: 'Amount' }).fill('10');
  await screenshot(page, 'sell-discount');
  await discount.getByRole('button', { name: 'Apply' }).click();
  await expect(cart.getByText('−NPR 240')).toBeVisible();
  await expect(cart.getByRole('button', { name: /^Pay NPR 2,160/ })).toBeVisible();
  await screenshot(page, 'sell-cart');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  // Hold puts the cart aside; recall brings it back with its discount.
  await cart.getByRole('button', { name: /^Hold/ }).click();
  await expect(cart.getByRole('heading', { name: 'The cart is empty' })).toBeVisible();
  await cart.getByRole('button', { name: /^Held carts/ }).click();
  await page.getByRole('menuitem', { name: new RegExp(name) }).click();
  await expect(cart.getByRole('button', { name: /^Pay NPR 2,160/ })).toBeVisible();
});
