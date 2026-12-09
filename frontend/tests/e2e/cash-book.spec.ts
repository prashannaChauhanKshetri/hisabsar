import { expect, test } from '@playwright/test';

import {
  controlsBelowTouchSize,
  expectNoSeriousA11yIssues,
  isPhone,
  logIn,
  screenshot,
} from './helpers';

const isTouch = () => ['phone', 'tablet-touch'].includes(test.info().project.name);

const row = (
  id: string,
  day: string,
  sales: number,
  expected: number,
  counted: number | null,
  left: number | null,
  reason = '',
) => ({
  id,
  day,
  registerCode: 'R1',
  status: counted === null ? 'OPEN' : 'CLOSED',
  floatNpr: 2000,
  cashSalesNpr: sales,
  cashRefundsNpr: id === 'b' ? 2450 : 0,
  creditReceivedCashNpr: id === 'a' ? 1000 : 0,
  cashInNpr: 0,
  cashOutNpr: id === 'b' ? 1500 : 0,
  expensesNpr: 120,
  expectedCashNpr: expected,
  countedCashNpr: counted,
  differenceNpr: counted === null ? null : counted - expected,
  cashReason: reason,
  leftNpr: left,
  closedBy: counted === null ? '' : 'Sunita Thapa',
});

/** Three days at one counter, the last still open, and a supplier paid by bank. */
const BOOK = {
  rows: [
    row('a', '2026-12-07', 14_700, 17_580, 17_580, 15_580),
    row('b', '2026-12-08', 9_800, 7_730, 7_680, 5_680, 'Gave change twice'),
    row('c', '2026-12-09', 4_900, 6_780, null, null),
  ],
  total: {
    cashSalesNpr: 29_400,
    cashRefundsNpr: 2450,
    creditReceivedCashNpr: 1000,
    cashInNpr: 0,
    cashOutNpr: 1500,
    expensesNpr: 360,
    differenceNpr: -50,
    leftNpr: 21_260,
  },
  supplierPayments: [
    {
      id: 'p1',
      paidOn: '2026-12-08',
      supplier: 'Kathmandu Kurtha Wholesale',
      method: 'BANK',
      amountNpr: 10_000,
      note: 'Cheque 004512',
    },
  ],
  supplierPaymentsNpr: 10_000,
};

const step = (at: string, kind: string, detail: string, amount: number, running: number) => ({
  at,
  kind,
  detail,
  whatFor: kind === 'EXPENSE' ? 'TEA' : '',
  amountNpr: amount,
  runningNpr: running,
});

const DAY = {
  row: BOOK.rows[1],
  steps: [
    step('2026-12-08T04:15:00Z', 'OPEN', '', 2000, 2000),
    step('2026-12-08T05:02:00Z', 'SALE', 'FEM-R1-8384-000041', 4900, 6900),
    step('2026-12-08T07:20:00Z', 'EXPENSE', 'Tea', -120, 6780),
    step('2026-12-08T09:45:00Z', 'SALE', 'FEM-R1-8384-000042', 4900, 11_680),
    step('2026-12-08T10:05:00Z', 'REFUND', 'FEM-R1-8384-000041', -2450, 9230),
    step('2026-12-08T11:30:00Z', 'CASH_OUT', 'Paid the tailor', -1500, 7730),
  ],
};

test('cash book: one row per counter-day, a day opens into its cash, Excel and print', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.print = () => undefined;
  });
  await logIn(page, '/cash?tab=book');
  // The real server first: this month's days, or none yet; never an error.
  await expect(page.getByRole('tab', { name: 'Cash book', selected: true })).toBeVisible();
  await expect(
    page
      .getByRole(isPhone() ? 'list' : 'table', { name: /^Cash book, / })
      .or(page.getByText('No day in this period')),
  ).toBeVisible();

  // Then three days the test serves, to see every kind of row.
  await page.route(/\/cash\/book\?/, (route) => route.fulfill({ json: BOOK }));
  await page.route(/\/cash\/book\/b$/, (route) => route.fulfill({ json: DAY }));
  await page.getByRole('combobox', { name: 'Period' }).click();
  await page.getByRole('option', { name: 'Last 7 days' }).click();
  await expect(page).toHaveURL(/tab=book&period=week/);
  const book = isPhone()
    ? page.getByRole('list', { name: /^Cash book, / })
    : page.getByRole('table', { name: /^Cash book, / });
  await expect(book).toContainText('Gave change twice');
  await expect(book).toContainText('Open now');
  await expect(page.getByRole('region', { name: 'Paid to suppliers' })).toContainText(
    'Kathmandu Kurtha Wholesale',
  );
  await page.mouse.move(0, 0);
  await screenshot(page, 'cash-book');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  // A day opens into its cash steps, with what the drawer should hold after each.
  await book.getByRole('button').nth(1).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('table')).toContainText('Paid the tailor');
  await expect(dialog.getByRole('table')).toContainText('Counted at close');
  await expect(dialog).toContainText('7,730');
  await screenshot(page, 'cash-book-day');
  await page.keyboard.press('Escape');

  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download Cash book as an Excel file' }).click();
  expect((await download).suggestedFilename()).toMatch(/^femina-cash-book-\d{4}-.*\.xlsx$/);
  await page.getByRole('button', { name: 'Print' }).click();
  await expect(page.locator('[data-print-root]')).toContainText('Gave change twice');
});

test('expenses: add rent paid by bank, see it by what for, reverse a wrong one', async ({
  page,
}) => {
  await logIn(page, '/cash?tab=expenses&period=today');
  await expect(page.getByRole('tab', { name: 'Expenses', selected: true })).toBeVisible();
  const note = `Rent ${Math.random().toString(36).slice(2, 7)}`;

  await page.getByRole('button', { name: /^Add expense/ }).click();
  const dialog = page.getByRole('dialog', { name: 'An expense paid outside the drawer' });
  await dialog.getByLabel(/^Amount/).fill('18000');
  await dialog.getByRole('combobox', { name: 'What for' }).click();
  await page.getByRole('option', { name: 'Rent' }).click();
  await dialog.getByLabel('Note').fill(note);
  await expect(
    dialog.getByText('Not from the drawer, so Day close does not change.'),
  ).toBeVisible();
  await screenshot(page, 'expenses-add');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();

  const list = isPhone()
    ? page.getByRole('list', { name: /^Expenses, / })
    : page.getByRole('table', { name: /^Expenses, / });
  await expect(list.getByRole('button', { name: note })).toBeVisible();
  await expect(page.getByRole('list', { name: 'By what for' })).toContainText('Rent');

  // A second one typed wrongly: reversed with a reason, still listed, no longer counted.
  const wrong = `${note} twice`;
  await page.getByRole('button', { name: /^Add expense/ }).click();
  await dialog.getByLabel(/^Amount/).fill('900');
  await dialog.getByText('Owner’s pocket').click();
  await dialog.getByLabel('Note').fill(wrong);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await list.getByRole('button', { name: wrong }).click();
  const opened = page.getByRole('dialog', { name: wrong });
  await opened.getByLabel(/^Entered wrongly/).fill('Typed twice');
  await opened.getByRole('button', { name: 'Reverse' }).click();
  await expect(opened).toBeHidden();
  await expect(list).toContainText('Reversed: Typed twice');
  // The screenshot without the notes that say so.
  await expect(page.getByText(/^Expense (saved|reversed)$/)).toHaveCount(0, { timeout: 10_000 });
  await page.mouse.move(0, 0);
  await screenshot(page, 'expenses');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download Expenses as an Excel file' }).click();
  expect((await download).suggestedFilename()).toMatch(/^femina-expenses-\d{4}-\d{2}-\d{2}\.xlsx$/);
});
