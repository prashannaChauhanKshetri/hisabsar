import { expect, type Page, test } from '@playwright/test';

import {
  controlsBelowTouchSize,
  expectNoSeriousA11yIssues,
  isPhone,
  logIn,
  screenshot,
} from './helpers';

const isTouch = () => ['phone', 'tablet-touch'].includes(test.info().project.name);

/** The list beside the report on a laptop (80em and up); a select on a tablet or a phone. */
async function chooseReport(page: Page, name: string) {
  if ((page.viewportSize()?.width ?? 0) < 1280) {
    await page.getByRole('combobox', { name: 'Report' }).click();
    await page.getByRole('option', { name }).click();
  } else {
    await page.getByRole('navigation', { name: 'Report' }).getByRole('button', { name }).click();
  }
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
}

async function choosePeriod(page: Page, name: string) {
  await page.getByRole('combobox', { name: 'Period' }).click();
  await page.getByRole('option', { name }).click();
}

test('reports: sales this month, months of the year, and the Excel file', async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => undefined;
  });
  await logIn(page, '/reports');
  await expect(page.getByRole('heading', { name: 'Sales summary', level: 2 })).toBeVisible();
  // The test shop sells every day of these tests: this month has figures, and a total.
  const total = isPhone()
    ? page.getByRole('listitem').filter({ hasText: 'Total' }).first()
    : page.getByRole('rowheader', { name: 'Total' });
  await expect(total).toBeVisible();
  await expect(page.getByText(/Counted as the drawer counts it/)).toBeVisible();
  await page.mouse.move(0, 0); // no column's tooltip in the picture
  await screenshot(page, 'reports-sales-summary');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  // The fiscal year comes month by month.
  await choosePeriod(page, 'This fiscal year');
  await expect(page.getByRole('radio', { name: 'By month' })).toBeChecked();
  await expect(page).toHaveURL(/period=year/);
  await expect(
    page
      .getByRole('rowheader', { name: /Mangsir$/ })
      .or(page.getByText(/Mangsir$/))
      .first(),
  ).toBeVisible();
  await page.mouse.move(0, 0);
  await screenshot(page, 'reports-sales-by-month');

  // The same rows, as an Excel file.
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download Sales summary as an Excel file' }).click();
  expect((await download).suggestedFilename()).toMatch(/^femina-sales-summary-\d{4}-.*\.xlsx$/);

  // And on paper: every column, with the total.
  await page.getByRole('button', { name: 'Print' }).click();
  const paper = page.locator('[data-print-root]');
  await expect(paper).toContainText('Sales summary');
  await expect(paper).toContainText('Total');
});

test('reports: payment methods, and a period that cannot be shown', async ({ page }) => {
  await logIn(page, '/reports');
  await chooseReport(page, 'Payment methods');
  await expect(page).toHaveURL(/report=payments/);
  await expect(page.getByText(/^Amounts in NPR\. Money in is/)).toBeVisible();
  await page.mouse.move(0, 0);
  await screenshot(page, 'reports-payments');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  // A chosen period starts from the days on screen.
  await choosePeriod(page, 'Choose days');
  await expect(page.getByRole('group', { name: 'From' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'To' })).toBeVisible();
  await expect(page).toHaveURL(/period=custom&from=\d{4}-\d{2}-\d{2}&to=/);
  await screenshot(page, 'reports-choose-days');

  // Last day before the first: said so, and nothing is asked of the server.
  await page.goto('/reports?report=payments&period=custom&from=2026-12-08&to=2026-12-01');
  await expect(page.getByRole('alert')).toHaveText('The first day comes after the last day.');
  await expect(page.getByRole('button', { name: /as an Excel file$/ })).toBeDisabled();
});

test('reports: items sold by design, then by size', async ({ page }) => {
  await logIn(page, '/reports');
  await chooseReport(page, 'Items sold');
  await expect(page).toHaveURL(/report=items/);
  // Each design names its code and what sold of each size and colour.
  await expect(page.getByText(/Pieces brought back come off the period/)).toBeVisible();
  await expect(page.getByText(/ — /).first()).toBeVisible();
  await page.mouse.move(0, 0);
  await screenshot(page, 'reports-items');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  await page
    .locator('label')
    .filter({ hasText: /^Size$/ })
    .click();
  await expect(page).toHaveURL(/group=size/);
  const size = isPhone()
    ? page.getByRole('listitem').filter({ hasText: /^M/ }).first()
    : page.getByRole('rowheader', { name: 'M', exact: true });
  await expect(size).toBeVisible();
  await screenshot(page, 'reports-items-by-size');
});
