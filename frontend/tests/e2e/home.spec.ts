import { expect, test } from '@playwright/test';

import { controlsBelowTouchSize, expectNoSeriousA11yIssues, logIn, screenshot } from './helpers';

const isTouch = () => ['phone', 'tablet-touch'].includes(test.info().project.name);

function totals(salesNpr: number, bills: number, cashNpr: number, qrNpr: number) {
  return {
    salesNpr,
    bills,
    averageBillNpr: bills ? Math.round(salesNpr / bills) : 0,
    cashNpr,
    qrNpr,
    givenBackNpr: 0,
  };
}

const item = {
  productId: '01900000-0000-7000-8000-000000000001',
  name: 'Chikankari cotton kurtha set',
  nameNe: 'चिकनकारी सुती कुर्था सेट',
  code: 'IK-101',
};

/** A Nepal day (UTC+5:45) `ago` days before today, as the API writes it: YYYY-MM-DD. */
function nepalDay(ago: number): string {
  const NEPAL_MS = (5 * 60 + 45) * 60_000;
  return new Date(Date.now() + NEPAL_MS - ago * 86_400_000).toISOString().slice(0, 10);
}

/** Fixed figures for today, so what Home writes can be checked exactly, on any day. */
const FIXED = {
  firstDay: nepalDay(0),
  lastDay: nepalDay(0),
  totals: { ...totals(3450, 2, 2450, 1000), givenBackNpr: 500 },
  previous: { ...totals(2300, 2, 2300, 0), averageBillNpr: 1500 },
  trend: [0, 1, 2, 3, 4, 5, 6].map((i) => ({
    day: nepalDay(6 - i),
    salesNpr: [4900, 0, 7350, 2450, 9800, 2300, 3450][i] ?? 0,
    bills: [2, 0, 3, 1, 4, 2, 2][i] ?? 0,
  })),
  bestSellers: [
    { ...item, variantId: 'v1', size: 'M', colour: 'White', qty: 3, salesNpr: 7350 },
    { ...item, variantId: 'v2', size: 'L', colour: 'Pink', qty: 1, salesNpr: 2450 },
  ],
  lowStock: [
    { ...item, variantId: 'v3', size: 'XL', colour: 'Pink', onHand: 0, lowStockLevel: 2 },
    { ...item, variantId: 'v4', size: 'S', colour: 'White', onHand: 1, lowStockLevel: 2 },
  ],
  lowStockCount: 5,
  recentBills: [],
  categories: [{ name: 'Indian Kurtha', nameNe: 'भारतीय कुर्था', qty: 4, salesNpr: 9800 }],
  sizes: [
    { name: 'M', nameNe: '', qty: 3, salesNpr: 7350 },
    { name: 'L', nameNe: '', qty: 1, salesNpr: 2450 },
  ],
  colours: [{ name: 'White', nameNe: '', qty: 3, salesNpr: 7350 }],
  hours: [
    { hour: 11, bills: 1, salesNpr: 1000 },
    { hour: 17, bills: 3, salesNpr: 7350 },
  ],
  slowMovers: [{ ...item, code: 'PK-204', name: 'Party wear sharara set', onHand: 9 }],
  slowMoverCount: 1,
  stock: { units: 412, valueNpr: 980000 },
  profit: { profitNpr: 1300, marginPercent: 38, unknownCostItems: 1 },
  credit: { owedNpr: 12500, overdueNpr: 4900, customersOwing: 4, receivedNpr: 1500 },
};

test('home writes the figures out: change, shares, profit, what sells and what runs low', async ({
  page,
}) => {
  await page.route('**/api/v1/reports/dashboard?*', (route) => route.fulfill({ json: FIXED }));
  await logIn(page);

  const main = page.getByRole('main');
  await expect(main.getByText('NPR 3,450').first()).toBeVisible();
  await expect(main.getByText('Up 50% vs yesterday')).toBeVisible();
  await expect(main.getByText('NPR 500 given back')).toBeVisible();
  await expect(main.getByText('About the same vs yesterday')).toBeVisible(); // bills: 2 and 2
  await expect(main.getByText('Up 15% vs yesterday')).toBeVisible(); // average: 1,725 and 1,500
  await expect(main.getByText('Cash · 71%')).toBeVisible();
  await expect(main.getByText('QR · 29%')).toBeVisible();
  await expect(main.getByText('38% of sales without VAT')).toBeVisible();
  await expect(main.getByText('1 item has no cost and is left out')).toBeVisible();

  const top = main.getByRole('list', { name: 'Top selling' });
  await expect(top.getByRole('listitem')).toHaveCount(2);
  await expect(top.getByRole('listitem').first()).toContainText('3 sold');
  await expect(top.getByRole('listitem').first()).toContainText('M · White · IK-101');

  await main.getByText('Size', { exact: true }).click();
  await expect(main.getByRole('list', { name: 'Size' }).getByRole('listitem')).toHaveCount(2);

  const hours = main.getByRole('list', { name: 'Busiest hours' });
  await expect(hours.getByRole('listitem').first()).toContainText('17:00–18:00');
  await expect(hours.getByRole('listitem').first()).toContainText('3 bills');

  const low = main.getByRole('list', { name: 'Running low' });
  await expect(low.getByRole('listitem').first()).toContainText('Out of stock');
  await expect(low.getByRole('listitem').nth(1)).toContainText('1 left');
  await expect(main.getByText('And 3 more')).toBeVisible();
  await expect(main.getByText('In stock: 412 pieces · NPR 9,80,000 at cost')).toBeVisible();
  await expect(main.getByRole('list', { name: 'Not selling' })).toContainText('9 in stock');

  // What customers owe, and the way to those who are overdue.
  await expect(main.getByText('4 customers owe')).toBeVisible();
  await expect(main.getByText('NPR 12,500')).toBeVisible();
  await expect(main.getByText('NPR 4,900')).toBeVisible();
  await main.getByRole('heading', { name: 'Credit' }).scrollIntoViewIfNeeded();
  await screenshot(page, 'home-credit');
  await main.getByRole('link', { name: 'See who is overdue' }).click();
  await expect(page).toHaveURL(/\/customers\?show=overdue/);
  await expect(main.getByRole('radio', { name: 'Overdue' })).toBeChecked();
  await page.goBack();

  // The chart has a table with every value, for screen readers and exact reading.
  await expect(main.getByRole('img', { name: /^Best day: .*NPR 9,800$/ })).toBeVisible();
  await main.getByText('Table', { exact: true }).click();
  await expect(main.getByRole('row')).toHaveCount(8);
});

test('home on the sample shop: periods, keys, a bill opened; light, dark, touch, phone', async ({
  page,
}) => {
  await logIn(page);
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expect(main.getByText('Sales', { exact: true })).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Sales by day' })).toBeVisible();
  await expect(main.getByText(/vs yesterday|No sales before to compare/).first()).toBeVisible();
  await screenshot(page, 'home-today');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  if (!isTouch()) {
    await page.keyboard.press('w');
    await expect(main.getByRole('radio', { name: '7 days' })).toBeChecked();
    await page.keyboard.press('m');
  } else if (test.info().project.name === 'phone') {
    await main.getByRole('combobox', { name: 'Period' }).click();
    await page.getByRole('option', { name: 'This month' }).click();
  } else {
    await main.getByText('This month', { exact: true }).click();
  }
  // On phones the period is a dropdown; from tablets up, tabs.
  if (test.info().project.name === 'phone') {
    await expect(main.getByRole('combobox', { name: 'Period' })).toHaveValue('This month');
  } else {
    await expect(main.getByRole('radio', { name: 'This month' })).toBeChecked();
  }
  // The comparison names the period whose figures are shown, so this waits for the month's.
  await expect(main.getByText(/vs the \d+ days before|No sales before/).first()).toBeVisible();
  await expect(main.locator('[aria-busy="true"]')).toHaveCount(0);
  await screenshot(page, 'home-month');
  await main.getByRole('heading', { name: 'Running low' }).scrollIntoViewIfNeeded();
  await screenshot(page, 'home-lists');

  const bills = main.getByRole('list', { name: 'Latest bills' });
  if ((await bills.count()) > 0) {
    const first = bills.getByRole('link').first();
    const number = (await first.locator('p').first().textContent()) ?? '';
    await first.click();
    await expect(page).toHaveURL(/\/bills\?bill=/);
    await expect(page.getByRole('dialog')).toContainText(number);
  }
});
