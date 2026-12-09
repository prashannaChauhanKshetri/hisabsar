import { expect, test } from '@playwright/test';

import {
  chooseCounter,
  controlsBelowTouchSize,
  expectNoSeriousA11yIssues,
  logIn,
  screenshot,
} from './helpers';

const isTouch = () => ['phone', 'tablet-touch'].includes(test.info().project.name);

test('open the day offline: the float and an expense wait on the device', async ({ page }) => {
  await logIn(page);
  await chooseCounter(page);
  // The server has no open day and cannot be reached for sending: everything stays here.
  await page.route('**/cash/day?*', (route) => route.fulfill({ json: { day: null } }));
  await page.route('**/cash/push', (route) => route.abort());
  await page.goto('/cash');

  await expect(page.getByRole('heading', { name: 'Open the day' })).toBeVisible();
  await screenshot(page, 'cash-open');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  await page.getByRole('textbox', { name: 'Cash in the drawer now' }).fill('2000');
  await page.getByRole('button', { name: 'Open the day' }).click();
  await expect(page.getByText(/^Opened on this device/)).toBeVisible();
  await expect(page.getByText('NPR 2,000').first()).toBeVisible();

  await page.getByRole('button', { name: /^Expense/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Expense' });
  const save = dialog.getByRole('button', { name: 'Save' });
  await expect(save).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Amount' }).fill('120');
  await dialog.getByRole('textbox', { name: 'Note' }).fill('Tea');
  await save.click();

  const row = page.getByRole('listitem').filter({ hasText: 'Tea' });
  await expect(row).toContainText('− NPR 120');
  await expect(row).toContainText('Waiting to send');
  await expect(page.getByText('NPR 1,880', { exact: true })).toBeVisible();
  await screenshot(page, 'cash-day');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);
});

test('cash in reaches the server and shows who did it', async ({ page }) => {
  await logIn(page);
  await chooseCounter(page);
  await page.goto('/cash');
  const expected = page.getByText('Cash that should be in the drawer');
  const opening = page.getByRole('heading', { name: 'Open the day' });
  await expect(expected.or(opening)).toBeVisible();
  // The test server's counter is shared by every test run: open the day only if nobody has.
  if (await opening.isVisible()) {
    await page.getByRole('textbox', { name: 'Cash in the drawer now' }).fill('1000');
    await page.getByRole('button', { name: 'Open the day' }).click();
    // Settled once the server has it, or has refused it because another run opened it meanwhile.
    await expect(page.getByText(/^Opened on this device/)).toBeHidden({ timeout: 15_000 });
    const refused = page.getByRole('button', { name: 'Remove' });
    if (await refused.isVisible()) await refused.click();
  }
  await expect(expected).toBeVisible();

  const note = `Change ${Math.random().toString(36).slice(2, 8)}`;
  await page.getByRole('button', { name: /^Cash in/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Cash in' });
  await dialog.getByRole('textbox', { name: 'Amount' }).fill('500');
  await dialog.getByRole('textbox', { name: 'Note' }).fill(note);
  await dialog.getByRole('button', { name: 'Save' }).click();

  const row = page.getByRole('listitem').filter({ hasText: note });
  await expect(row).toContainText('+ NPR 500');
  await expect(row).toContainText('Sunita Thapa', { timeout: 15_000 }); // sent and read back
  await expect(row).not.toContainText('Waiting to send');
});

// The real close runs in the backend tests. Here the server's answers are fixed: the test server has
// one counter, shared by every run, and closing its day would break the runs beside this one.
const OPEN_DAY = {
  id: 'day-1',
  clientUuid: 'day-1-client',
  registerCode: 'R1',
  status: 'OPEN',
  openedAt: '2026-12-07T03:15:00Z',
  openedBy: 'Sunita Thapa',
  closing: null,
  summary: {
    floatNpr: 2000,
    cashSalesNpr: 2450,
    qrSalesNpr: 2450,
    cashRefundsNpr: 0,
    qrRefundsNpr: 0,
    cashInNpr: 500,
    cashOutNpr: 0,
    expensesNpr: 120,
    expectedCashNpr: 4830,
    qrNpr: 2450,
    bills: 2,
    lateBills: 0,
    creditSalesNpr: 0,
    creditReceivedCashNpr: 0,
    creditReceivedQrNpr: 0,
  },
  movements: [
    {
      id: 'm1',
      clientUuid: 'm1',
      kind: 'CASH_IN',
      amountNpr: 500,
      note: 'Change from the bank',
      occurredAt: '2026-12-07T04:00:00Z',
      whatFor: '',
      by: 'Sunita Thapa',
    },
    {
      id: 'm2',
      clientUuid: 'm2',
      kind: 'EXPENSE',
      amountNpr: 120,
      note: 'Tea',
      occurredAt: '2026-12-07T06:30:00Z',
      whatFor: 'TEA',
      by: 'Sunita Thapa',
    },
  ],
};
const NOTES = { 1000: 4, 500: 1, 100: 3, 50: 0, 20: 1, 10: 0, 5: 0 };
const CLOSED_DAY = {
  ...OPEN_DAY,
  status: 'CLOSED',
  closing: {
    closedAt: '2026-12-07T13:45:00Z',
    closedBy: 'Sunita Thapa',
    notes: Object.entries(NOTES)
      .map(([note, count]) => ({ noteNpr: Number(note), count }))
      .reverse(),
    coinsNpr: 5,
    countedCashNpr: 4825,
    expectedCashNpr: 4830,
    qrNpr: 2450,
    qrMerchantNpr: 2450,
    cashReason: 'Gave change for a 1000 note',
    qrReason: '',
  },
};

test('close the day: count the notes, check QR, explain the difference, print', async ({
  page,
}) => {
  await logIn(page);
  await chooseCounter(page);
  let closed = false;
  await page.route(/\/cash\/day\?/, (route) =>
    route.fulfill({ json: { day: closed ? null : OPEN_DAY } }),
  );
  await page.route(/\/cash\/days\?/, (route) =>
    route.fulfill({
      json: {
        next: null,
        previous: null,
        results: closed
          ? [
              {
                id: 'day-1',
                registerCode: 'R1',
                openedAt: OPEN_DAY.openedAt,
                closedAt: CLOSED_DAY.closing.closedAt,
                closedBy: 'Sunita Thapa',
                expectedCashNpr: 4830,
                countedCashNpr: 4825,
                qrNpr: 2450,
                qrMerchantNpr: 2450,
              },
            ]
          : [],
      },
    }),
  );
  await page.route(/\/cash\/days\/day-1$/, (route) => route.fulfill({ json: CLOSED_DAY }));
  await page.route(/\/cash\/days\/day-1\/close$/, (route) => {
    closed = true;
    return route.fulfill({ json: CLOSED_DAY });
  });
  await page.goto('/cash');

  await expect(page.getByText('NPR 4,830', { exact: true })).toBeVisible();
  await expect(page.getByText('No day has been closed on this counter yet.')).toBeVisible();
  await page.getByRole('button', { name: /^Close the day/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Close the day' });
  const close = dialog.getByRole('button', { name: /^Close the day/ });
  await expect(close).toBeDisabled();
  await expect(dialog.getByText(/^Short by/)).toBeHidden(); // not before counting starts
  await screenshot(page, 'cash-close');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  // Enter goes to the next note, as on paper; it never closes the day.
  const thousands = dialog.getByRole('textbox', { name: 'How many NPR 1,000 notes' });
  await thousands.fill('4');
  await thousands.press('Enter');
  await expect(dialog.getByRole('textbox', { name: 'How many NPR 500 notes' })).toBeFocused();
  await dialog.getByRole('textbox', { name: 'How many NPR 500 notes' }).fill('1');
  await dialog.getByRole('textbox', { name: 'How many NPR 100 notes' }).fill('3');
  await dialog.getByRole('textbox', { name: 'How many NPR 20 notes' }).fill('1');
  await dialog.getByRole('textbox', { name: 'Coins' }).fill('5');
  await expect(dialog.getByText('Short by NPR 5')).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Total in the merchant app' }).fill('2450');
  await expect(dialog.getByText('Matches')).toBeVisible();
  await expect(close).toBeDisabled(); // the difference needs a reason (C4)
  await dialog
    .getByRole('textbox', { name: 'Why is the cash different?' })
    .fill('Gave change for a 1000 note');
  await screenshot(page, 'cash-close-counted');

  const sent = page.waitForRequest(/\/close$/);
  await close.click();
  expect((await sent).postDataJSON()).toMatchObject({
    notes: Object.entries(NOTES)
      .map(([note, count]) => ({ noteNpr: Number(note), count }))
      .reverse(),
    coinsNpr: 5,
    qrMerchantNpr: 2450,
    expectedCashNpr: 4830,
    qrNpr: 2450,
    cashReason: 'Gave change for a 1000 note',
    qrReason: '',
  });

  const summary = page.getByRole('dialog', { name: 'The day is closed' });
  await expect(summary.getByText('Day summary')).toBeVisible();
  await expect(summary.getByRole('button', { name: 'Print' })).toBeVisible();
  await expect(summary.getByText('Gave change for a 1000 note')).toBeVisible();
  await screenshot(page, 'cash-closed');
  await expectNoSeriousA11yIssues(page);

  await summary.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('heading', { name: 'Open the day' })).toBeVisible();
  const earlier = page.getByRole('button').filter({ hasText: 'Counted NPR 4,825' });
  await expect(earlier).toContainText('Short by NPR 5');
  await screenshot(page, 'cash-earlier');
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);
});
