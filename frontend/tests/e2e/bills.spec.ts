import { expect, test, type Page } from '@playwright/test';

import {
  chooseCounter,
  controlsBelowTouchSize,
  createAndOpen,
  expectNoSeriousA11yIssues,
  isPhone,
  isTouch,
  logIn,
  screenshot,
  sellOne,
} from './helpers';

/** Makes a product, sells one for cash, and returns the number the server gave the bill. */
async function sellNew(page: Page) {
  await logIn(page);
  const { code, name } = await createAndOpen(page);
  await chooseCounter(page);
  // The pull leaves out the last few seconds of changes (they may still be committing).
  await page.waitForTimeout(5_500);
  await page.goto('/sell');
  const pushed = page.waitForResponse((r) => r.url().endsWith('/sync/push'));
  await sellOne(page, code);
  const { results } = (await (await pushed).json()) as { results: { billNo: string }[] };
  return { code, name, billNo: results[0]?.billNo ?? '' };
}

/** The Bills list, narrowed to one bill: the test server is shared by every run, so the list may
 * start with other runs' bills. */
async function openBills(page: Page, billNo: string, search = 'Search by bill number') {
  await page.goto('/bills');
  await page.getByRole('textbox', { name: search }).fill(billNo);
}

test('find a bill, read it as it was printed, print a copy', async ({ page }) => {
  test.slow(); // creates a product and waits for the device to pull it
  const { code, name, billNo } = await sellNew(page);

  await openBills(page, billNo);
  const row = page.getByRole('button', { name: new RegExp(billNo) });
  await expect(row).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Today, / })).toBeVisible();
  await screenshot(page, 'bills');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  const search = page.getByRole('textbox', { name: 'Search by bill number' });
  await search.fill('no such number');
  await expect(page.getByRole('heading', { name: 'No bill matches' })).toBeVisible();
  await search.fill(billNo.toLowerCase());
  await expect(row).toBeVisible();
  await page.getByText('QR', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No bill matches' })).toBeVisible();
  await page.getByText('Cash', { exact: true }).click();
  await page.getByRole('combobox', { name: 'When' }).click();
  await screenshot(page, 'bills-when');
  await page.getByRole('option', { name: 'Yesterday' }).click();
  await expect(page.getByRole('heading', { name: 'No bill matches' })).toBeVisible();
  await page.getByRole('combobox', { name: 'When' }).click();
  await page.getByRole('option', { name: 'Today' }).click();

  await row.click();
  const bill = page.getByRole('dialog', { name: billNo, exact: true });
  await expect(bill.getByText(`${name} (S, Black) ${code}`)).toBeVisible();
  await expect(bill.getByText(/^Sold by /)).toBeVisible();
  await screenshot(page, 'bill');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page, '[role=dialog]')).toEqual([]);

  // The copy says so on paper. The print dialog itself is stubbed.
  await page.evaluate(() => {
    window.print = () => undefined;
  });
  await bill.getByRole('button', { name: 'Print a copy' }).click();
  await page.emulateMedia({ media: 'print' });
  const sheet = page.locator('[data-print-root]');
  await expect(sheet).toContainText('Copy');
  await expect(sheet).toContainText(billNo);
  await screenshot(page, 'bill-copy-print');
  await page.emulateMedia({ media: 'screen' });

  // Back closes the bill and stays on the page, which matters most on a phone.
  await page.goBack();
  await expect(bill).toBeHidden();
  await expect(page).toHaveURL(/\/bills$/);
  await expect(row).toBeVisible();

  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('hs-preferences') ?? '{}') as {
      state?: object;
    };
    localStorage.setItem(
      'hs-preferences',
      JSON.stringify({ version: 1, ...saved, state: { ...saved.state, language: 'ne' } }),
    );
  });
  await openBills(page, billNo, 'बिल नम्बरले खोज्नुहोस्');
  await expect(page.getByRole('heading', { name: 'बिलहरू' })).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(billNo) })).toBeVisible();
  await screenshot(page, 'bills-ne');
});

test('cancel a bill: it stays in the list, marked, with its number', async ({ page }) => {
  test.slow();
  const { billNo, code } = await sellNew(page);

  await openBills(page, billNo);
  const row = page.getByRole('button', { name: new RegExp(billNo) });
  await row.click();
  const bill = page.getByRole('dialog', { name: billNo, exact: true });
  await bill.getByRole('button', { name: 'Cancel bill' }).click();

  const dialog = page.getByRole('dialog', { name: `Cancel ${billNo}` });
  const confirm = dialog.getByRole('button', { name: 'Cancel bill' });
  await expect(dialog.getByText('Give the customer NPR 1,000 in cash.')).toBeVisible();
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Reason' }).fill('Wrong item');
  // Rule 5: the bill's number is typed first; its last part is enough.
  await expect(confirm).toBeDisabled();
  const typed = dialog.getByRole('textbox', { name: 'Type the bill number to confirm' });
  const seq = String(Number(billNo.split('-').at(-1)));
  await typed.fill(`${seq}1`);
  await expect(confirm).toBeDisabled();
  await typed.fill(seq);
  await expect(confirm).toBeEnabled();

  // By QR, the money must be sent first.
  await dialog.getByText('QR', { exact: true }).click();
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('checkbox', { name: 'I sent the customer NPR 1,000' }).check();
  await expect(confirm).toBeEnabled();
  await screenshot(page, 'bill-cancel');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page, '[role=dialog]')).toEqual([]);
  await confirm.click();

  await expect(dialog).toBeHidden();
  await expect(bill.getByText('Cancelled: Wrong item')).toBeVisible();
  await expect(bill.getByText(/^Given back by QR:/)).toContainText('NPR 1,000');
  await expect(bill.getByRole('button', { name: 'Cancel bill' })).toBeHidden();
  await screenshot(page, 'bill-cancelled');
  await expectNoSeriousA11yIssues(page);
  await bill.getByRole('button', { name: 'Close' }).click();

  await page.getByText('Cancelled', { exact: true }).first().click();
  await expect(row).toContainText('Cancelled');
  await screenshot(page, 'bills-cancelled');
  await expectNoSeriousA11yIssues(page);

  // The piece is back: 2 in stock, as before the sale.
  await page.goto('/products');
  await page.getByRole('textbox', { name: /^Search by name/ }).fill(code);
  await expect(page.getByRole('listitem').filter({ hasText: code })).toContainText('2 in stock');
});

test('take an item back: the money, the stock and a slip', async ({ page }) => {
  test.slow();
  const { billNo, code, name } = await sellNew(page);

  await openBills(page, billNo);
  const row = page.getByRole('button', { name: new RegExp(billNo) });
  await row.click();
  const bill = page.getByRole('dialog', { name: billNo, exact: true });
  await bill.getByRole('button', { name: 'Return items' }).click();

  const dialog = page.getByRole('dialog', { name: `Return from ${billNo}` });
  const confirm = dialog.getByRole('button', { name: 'Take back' });
  await expect(dialog.getByText('Sold today.')).toBeVisible();
  await expect(confirm).toBeDisabled();
  const more = dialog.getByRole('button', { name: `One more ${name}` });
  await more.click();
  await expect(more).toBeDisabled(); // only one was sold
  await expect(dialog.getByText('Give the customer NPR 1,000 in cash.')).toBeVisible();
  await dialog.getByRole('checkbox', { name: 'Damaged' }).check();
  await screenshot(page, 'bill-return');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page, '[role=dialog]')).toEqual([]);

  // The answer is lost: the choices stay as sent, and pressing again does not return it twice.
  await page.route('**/returns', async (route) => {
    await route.fetch();
    await route.abort();
  });
  await confirm.click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: 'Damaged' })).toBeDisabled();
  await page.unroute('**/returns');
  await confirm.click();

  await expect(dialog).toBeHidden();
  await expect(bill.getByText(/^\S+-R\d{6}$/)).toHaveCount(1);
  await expect(bill.getByRole('button', { name: 'Return items' })).toBeHidden();
  await expect(bill.getByRole('button', { name: 'Cancel bill' })).toBeHidden();
  await screenshot(page, 'bill-returned');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page, '[role=dialog]')).toEqual([]);

  await page.evaluate(() => {
    window.print = () => undefined;
  });
  await bill.getByRole('button', { name: 'Print slip' }).click();
  await page.emulateMedia({ media: 'print' });
  const sheet = page.locator('[data-print-root]');
  await expect(sheet).toContainText('Return No.');
  await expect(sheet).toContainText('Given back');
  await screenshot(page, 'bill-return-print');
  await page.emulateMedia({ media: 'screen' });

  await bill.getByRole('button', { name: 'Close' }).click();
  await expect(row).toContainText('Returned NPR 1,000');
  await screenshot(page, 'bills-returned');

  // Damaged, so it does not go back on the shelf: 1 left of 2.
  await page.goto('/products');
  await page.getByRole('textbox', { name: /^Search by name/ }).fill(code);
  await expect(page.getByRole('listitem').filter({ hasText: code })).toContainText('1 in stock');
});

test('exchange: bring one back, take two, pay the difference', async ({ page }) => {
  test.slow();
  const { billNo, code, name } = await sellNew(page);

  await openBills(page, billNo);
  const row = page.getByRole('button', { name: new RegExp(billNo) });
  await row.click();
  const bill = page.getByRole('dialog', { name: billNo, exact: true });
  await bill.getByRole('button', { name: 'Return items' }).click();
  const dialog = page.getByRole('dialog', { name: `Return from ${billNo}` });
  await dialog.getByRole('button', { name: `One more ${name}` }).click();
  await dialog.getByRole('button', { name: 'Exchange' }).click();

  // On Sell, what came back stays in view while the new items are chosen.
  await expect(page).toHaveURL(/\/sell$/);
  const banner = page.getByRole('region', { name: 'Exchange' });
  await expect(banner).toContainText(`Exchange from ${billNo}`);
  await expect(banner).toContainText('worth NPR 1,000');
  await page.getByRole('searchbox', { name: 'Find an item' }).fill(code);
  const tile = page.getByRole('button', { name: new RegExp(`^Kurtha ${code}`) });
  await tile.click();
  await tile.click();
  await screenshot(page, 'sell-exchange');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);
  if (isPhone()) {
    await page.getByRole('button', { name: /2 items/ }).click();
  }
  await page.getByRole('button', { name: /^Pay NPR/ }).click();

  const checkout = page.getByRole('dialog', { name: 'Checkout' });
  await expect(
    checkout.getByText('Bill NPR 2,000, less NPR 1,000 for the items brought back'),
  ).toBeVisible();
  await checkout.getByRole('button', { name: 'NPR 1,000', exact: true }).click();
  await screenshot(page, 'sell-exchange-checkout');
  await expectNoSeriousA11yIssues(page);
  const pushed = page.waitForResponse((r) => r.url().endsWith('/sync/push'));
  await checkout.getByRole('button', { name: /^Complete sale/ }).click();
  await expect(checkout.getByRole('heading', { name: 'Bill saved' })).toBeVisible();
  const { results } = (await (await pushed).json()) as {
    results: { status: string; billNo: string }[];
  };
  expect(results[0]?.status).toBe('saved');
  await checkout.getByRole('button', { name: 'New sale' }).click();
  await expect(banner).toBeHidden();

  // The old bill shows the return; the new one, paid partly by the exchange.
  await openBills(page, billNo);
  await expect(row).toContainText('Returned NPR 1,000');
  await openBills(page, results[0]?.billNo ?? '-');
  await page.getByRole('button', { name: new RegExp(results[0]?.billNo ?? '-') }).click();
  const exchanged = page.getByRole('dialog', { name: results[0]?.billNo ?? '-', exact: true });
  await expect(exchanged.getByText('Exchange', { exact: true })).toBeVisible();
  await screenshot(page, 'bill-exchanged');
  await expectNoSeriousA11yIssues(page);
});
