import { expect, test } from '@playwright/test';

import {
  chooseCounter,
  controlsBelowTouchSize,
  createAndOpen,
  expectNoSeriousA11yIssues,
  logIn,
  screenshot,
  sellOne,
} from './helpers';

const isTouch = () => ['phone', 'tablet-touch'].includes(test.info().project.name);

test('find a bill, read it as it was printed, print a copy', async ({ page }) => {
  test.slow(); // creates a product and waits for the device to pull it
  await logIn(page);
  const { code, name } = await createAndOpen(page);
  await chooseCounter(page);
  await page.waitForTimeout(5_500);
  await page.goto('/sell');
  const pushed = page.waitForResponse((r) => r.url().endsWith('/sync/push'));
  await sellOne(page, code);
  const { results } = (await (await pushed).json()) as { results: { billNo: string }[] };
  const billNo = results[0]?.billNo ?? '';

  await page.goto('/bills');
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
  const bill = page.getByRole('dialog', { name: billNo });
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
  await page.goto('/bills');
  await expect(page.getByRole('heading', { name: 'बिलहरू' })).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(billNo) })).toBeVisible();
  await screenshot(page, 'bills-ne');
});
