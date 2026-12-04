import { expect, test, type Page } from '@playwright/test';

import { code128Widths, QUIET_ZONE } from '../../src/lib/code128';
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
  // What comes next (a scanner types) replaces it, instead of being added to it.
  await page.keyboard.type('88888888');
  await page.keyboard.press('Enter');
  await expect(page.getByText('No item has the barcode 88888888.')).toBeVisible();

  await search.fill(code);
  const tile = page.getByRole('button', { name: new RegExp(name) });
  await expect(tile).toBeVisible({ timeout: 15_000 });
  await screenshot(page, 'sell-catalog');
  await tile.click();

  const picker = page.getByRole('dialog', { name: new RegExp(name) });
  await expect(picker.getByRole('button', { name: /^Add S, Black\. 2 in stock/ })).toBeVisible();
  await screenshot(page, 'sell-picker');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page, '[role=dialog]')).toEqual([]);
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

test('pay in cash, see the change, print the 80 mm bill, start the next sale', async ({ page }) => {
  test.slow();
  await logIn(page);
  const { code, name } = await createTwoSizeProduct(page);
  await chooseCounter(page);
  await page.waitForTimeout(5_500);
  await page.goto('/sell');

  await page.getByRole('searchbox', { name: 'Find an item' }).fill(code);
  await page.getByRole('button', { name: new RegExp(name) }).click();
  await page.getByRole('button', { name: /^Add S, Black\./ }).click();
  if (isPhone()) await page.getByRole('button', { name: /^1 item · NPR 1,000 · Pay/ }).click();
  await page.getByRole('button', { name: /^Pay NPR 1,000/ }).click();

  const checkout = page.getByRole('dialog', { name: 'Checkout' });
  await expect(checkout.getByText('Amount to pay')).toBeVisible();
  const complete = checkout.getByRole('button', { name: 'Complete sale' });

  // QR: one tick. Split: the cash part, the rest by QR; the tick does not carry over.
  await checkout.getByText('QR', { exact: true }).click();
  await checkout.getByRole('checkbox', { name: 'Customer paid NPR 1,000 by QR' }).check();
  await expect(complete).toBeEnabled();
  await screenshot(page, 'checkout-qr');
  await expectNoSeriousA11yIssues(page);
  await checkout.getByText('Split', { exact: true }).click();
  if (isTouch()) {
    const pad = checkout.getByRole('group', { name: 'Number pad' });
    for (const key of ['4', '00'])
      await pad.getByRole('button', { name: key, exact: true }).click();
  } else {
    await checkout.getByRole('textbox', { name: 'Cash part' }).fill('400');
  }
  await expect(
    checkout.getByRole('checkbox', { name: 'Customer paid NPR 600 by QR' }),
  ).not.toBeChecked();
  await expect(complete).toBeDisabled();
  await screenshot(page, 'checkout-split');
  await expectNoSeriousA11yIssues(page);
  await checkout.getByText('Cash', { exact: true }).click();
  // Start the cash from empty again.
  if (isTouch()) {
    const back = checkout.getByRole('button', { name: 'Delete the last digit' });
    for (let i = 0; i < 3; i += 1) await back.click();
  } else {
    await checkout.getByRole('textbox', { name: 'Cash received' }).fill('');
  }
  await expect(complete).toBeDisabled();
  await expect(checkout.getByText('Enter the cash received')).toBeVisible();

  // Too little cash says how much more is needed.
  if (isTouch()) {
    const pad = checkout.getByRole('group', { name: 'Number pad' });
    for (const key of ['9', '0', '0'])
      await pad.getByRole('button', { name: key, exact: true }).click();
  } else {
    await checkout.getByRole('textbox', { name: 'Cash received' }).fill('900');
  }
  await expect(checkout.getByText('NPR 100 more needed')).toBeVisible();

  // A quick amount: the change to give appears, large.
  await checkout.getByRole('button', { name: 'NPR 1,500' }).click();
  await expect(checkout.getByText('Change to give')).toBeVisible();
  await expect(checkout.getByText('NPR 500', { exact: true })).toBeVisible();
  await expect(complete).toBeEnabled();
  await screenshot(page, 'checkout-cash');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page, '[role=dialog]')).toEqual([]);

  await complete.click();
  await expect(checkout.getByRole('heading', { name: 'Bill saved' })).toBeVisible();
  await expect(checkout.getByText(/^[A-Z0-9]{2,6}-R1-\d{4}-\d{6}$/)).toBeVisible();
  await expect(checkout.getByRole('button', { name: 'New sale' })).toBeFocused();
  await screenshot(page, 'checkout-done');

  // The print sheet, as the printer gets it (the print dialog itself is stubbed).
  await page.evaluate(() => {
    window.print = () => undefined;
  });
  await checkout.getByRole('button', { name: 'Print bill' }).click();
  await page.emulateMedia({ media: 'print' });
  const sheet = page.locator('[data-print-root]');
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText(`${name} (S, Black)`);
  await expect(sheet).toContainText('NPR 1,000');
  await expect(sheet).toContainText('Change');
  // Nothing runs past the 72 mm the printer can reach: a cut bill number is a wrong bill number.
  const cut = await sheet.evaluate((root) => {
    const right = root.querySelector('hr')?.getBoundingClientRect().right ?? 0;
    return [...root.querySelectorAll('td, th, div > div')]
      .filter((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getBoundingClientRect().right > right + 0.5;
      })
      .map((el) => el.textContent);
  });
  expect(cut).toEqual([]);
  await sheet.screenshot({
    path: `tests/e2e/screenshots/${test.info().project.name}/bill-80mm.png`,
  });
  await page.emulateMedia({ media: 'screen' });

  await checkout.getByRole('button', { name: 'New sale' }).click();
  await expect(checkout).toBeHidden();
  // Ready for the next customer: nothing left in the search, and a scan lands there.
  await expect(page.getByRole('searchbox', { name: 'Find an item' })).toHaveValue('');
  if (!isTouch()) await expect(page.getByRole('searchbox', { name: 'Find an item' })).toBeFocused();
  if (!isPhone())
    await expect(page.getByRole('heading', { name: 'The cart is empty' })).toBeVisible();
});

/** A camera that shows whatever tag `window.showTag(widths)` draws; null shows a blank wall. */
async function fakeCamera(page: Page) {
  await page.addInitScript((quiet) => {
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 1280; // a phone held upright
    const pen = canvas.getContext('2d');
    let tag: number[] | null = null;
    const draw = () => {
      if (!pen) return;
      pen.fillStyle = 'white';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      if (!tag) return;
      pen.fillStyle = 'black';
      const bar = 5;
      const total = tag.reduce((a, b) => a + b, 0) + 2 * quiet;
      let x = (canvas.width - total * bar) / 2 + quiet * bar;
      tag.forEach((width, i) => {
        if (i % 2 === 0) pen.fillRect(x, 560, width * bar, 160);
        x += width * bar;
      });
    };
    setInterval(draw, 50);
    Object.assign(window, {
      showTag: (widths: number[] | null) => {
        tag = widths;
      },
    });
    navigator.mediaDevices.getUserMedia = () => {
      const stream = canvas.captureStream(20);
      Object.assign(window, { camera: stream });
      return Promise.resolve(stream);
    };
  }, QUIET_ZONE);
}

const showTag = (page: Page, barcode: string | null) =>
  page.evaluate(
    (widths) => {
      (window as unknown as { showTag: (w: number[] | null) => void }).showTag(widths);
    },
    barcode ? code128Widths(barcode) : null,
  );

test('scan price tags with the camera, also with no network', async ({ page, context }) => {
  test.skip(!isTouch(), 'The Scan button is for phones and tablets');
  test.slow();
  await fakeCamera(page);
  await logIn(page);
  const { code, name } = await createTwoSizeProduct(page);
  const barcode = await page.evaluate(async (search) => {
    const response = await fetch(`/api/v1/products?search=${search}`);
    const body = (await response.json()) as {
      results: { variants: { size: string; barcode: string }[] }[];
    };
    return body.results[0]?.variants.find((v) => v.size === 'M')?.barcode ?? '';
  }, code);
  await chooseCounter(page);
  await page.waitForTimeout(5_500);
  const decoder = page.waitForResponse(/zxing_reader.*\.wasm/);
  await page.goto('/sell');
  await (await decoder).finished();
  await page.getByRole('searchbox', { name: 'Find an item' }).fill(code);
  await expect(page.getByRole('button', { name: new RegExp(name) })).toBeVisible();

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Scan', exact: true }).click();
  const scanner = page.getByRole('dialog', { name: 'Scan a price tag' });
  await expect(scanner.getByText('Hold the barcode inside the frame.')).toBeVisible();
  await showTag(page, barcode);
  await expect(scanner.getByText(`Added ${name}, M, Black`)).toBeVisible();
  await screenshot(page, 'sell-scan');
  await expectNoSeriousA11yIssues(page);
  expect(await controlsBelowTouchSize(page, '[role=dialog]')).toEqual([]);

  // Still in view: counted once. Gone and shown again: counted again.
  await page.waitForTimeout(1_500);
  await showTag(page, null);
  await page.waitForTimeout(1_500);
  await showTag(page, barcode);
  await expect(page.getByRole('status').filter({ hasText: '2 items, NPR 2,400' })).toHaveCount(1);
  await showTag(page, '99999999');
  await expect(scanner.getByText('No item has the barcode 99999999.')).toBeVisible();

  // Closing turns the camera off.
  await scanner.getByRole('button', { name: 'Done' }).click();
  await expect(scanner).toBeHidden();
  const live = await page.evaluate(() =>
    (window as unknown as { camera: MediaStream }).camera
      .getTracks()
      .some((track) => track.readyState === 'live'),
  );
  expect(live).toBe(false);
});
