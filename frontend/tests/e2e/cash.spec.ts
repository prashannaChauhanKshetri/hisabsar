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
