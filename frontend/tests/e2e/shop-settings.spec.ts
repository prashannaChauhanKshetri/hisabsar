import path from 'node:path';

import { expect, test } from '@playwright/test';

import { controlsBelowTouchSize, expectNoSeriousA11yIssues, logIn, screenshot } from './helpers';

const fixture = (name: string) => path.join(import.meta.dirname, 'fixtures', name);

test.describe('Settings: shop and this device', () => {
  test.beforeEach(async ({ page }) => {
    await logIn(page, '/settings?section=shop');
  });

  test('the shop section on every device', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Shop details' })).toBeVisible();
    // Until the first bill, the prefix field shows an example number; after it, that it is fixed.
    await expect(
      page
        .getByText(/^FEM-R1-\d{4}-000001$/)
        .or(page.getByText(/^Fixed: bills have already been made/)),
    ).toBeVisible();
    await screenshot(page, 'settings-shop');
    await page.getByRole('heading', { name: 'Bills' }).scrollIntoViewIfNeeded();
    await screenshot(page, 'settings-shop-bills');
    await expectNoSeriousA11yIssues(page);
    const overdue = page.getByRole('textbox', { name: 'Credit is overdue after' });
    await overdue.scrollIntoViewIfNeeded();
    await expect(overdue).toHaveValue(/^\d+ days$/);
    await screenshot(page, 'settings-shop-customers');
  });

  // The shop's settings are shared by every test run, so only one device project changes them.
  test('save details, then a logo that shows in the top bar', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop-light', 'Changes shared settings: one project only');
    const footer = `Thank you ${String(Date.now())}`;
    const save = page.getByRole('button', { name: 'Save changes' });
    await expect(save).toBeDisabled();
    await page.getByLabel('Bill footer').fill(footer);
    await save.click();
    await expect(page.getByText('Shop settings saved')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Bill footer')).toHaveValue(footer);

    // VAT without a PAN is stopped before it reaches the server.
    await page.getByText('Added on top', { exact: true }).click();
    await save.click();
    await expect(page.getByText('Add your PAN/VAT number before turning VAT on.')).toBeVisible();
    await page.getByText('No VAT', { exact: true }).click();

    await page.locator('input[type=file]').setInputFiles(fixture('logo.png'));
    await expect(page.getByText('Logo saved')).toBeVisible();
    // Decorative (the shop name is next to it), so it is found by its source, not a role.
    const topBarLogo = page.locator('header img[src*="/logo/"]');
    await expect(topBarLogo).toBeVisible();

    await page.getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByText('Logo removed')).toBeVisible();
    await expect(topBarLogo).toHaveCount(0);
  });

  test('touch: every control in the shop settings is at least 48 × 48 px', async ({
    page,
  }, info) => {
    test.skip(!['tablet-touch', 'phone'].includes(info.project.name), 'Touch devices only');
    await page.getByText('Added on top', { exact: true }).click(); // shows the VAT rate too
    expect(await controlsBelowTouchSize(page)).toEqual([]);
  });

  test('this device is a counter, shown in the top bar', async ({ page }) => {
    await page.getByRole('link', { name: 'This device' }).click();
    await expect(page).toHaveURL(/section=device/);
    await page.getByPlaceholder('Choose a counter').click();
    await page.getByRole('option', { name: /^R1 · / }).click();
    await expect(page.locator('header').getByText('R1', { exact: true })).toBeVisible();
    await screenshot(page, 'settings-device');
    await expectNoSeriousA11yIssues(page);
  });
});
