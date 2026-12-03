import { expect, test, type Page } from '@playwright/test';

import { expectNoSeriousA11yIssues, logIn, screenshot } from './helpers';

/** A one-size, one-colour product (Black S, NPR 1,000, 2 in stock), opened from the list. */
async function createAndOpen(page: Page) {
  const code = `E2E-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
  const name = `Leggings ${code}`;
  await page.goto('/products/new');
  await page.getByLabel(/^Design code/).fill(code);
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await page.getByText('S', { exact: true }).click();
  await page.getByText('Black', { exact: true }).click();
  await page.getByLabel('Price Black S').fill('1000');
  await page.getByLabel('Stock Black S').fill('2');
  await page.getByRole('button', { name: 'Save product' }).click();
  await expect(page).toHaveURL(/\/products$/);

  await page.getByRole('textbox', { name: /^Search by name/ }).fill(code);
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
  return { code, name };
}

test.describe('product editor', () => {
  test.beforeEach(async ({ page }) => {
    await logIn(page, '/products');
  });

  test('change a price with a reason and see it in the history', async ({ page }) => {
    await createAndOpen(page);
    await screenshot(page, 'product-editor');
    await expectNoSeriousA11yIssues(page);

    await page.getByRole('button', { name: 'Change price of Black S' }).click();
    const dialog = page.getByRole('dialog', { name: 'Change price of Black S' });
    await dialog.getByLabel('New price').fill('1200');
    await dialog.getByLabel('Reason').fill('Dashain offer');
    await dialog.getByRole('button', { name: 'Save changes' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('main').getByText('NPR 1,200', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'History of Black S' }).click();
    const drawer = page.getByRole('dialog', { name: 'History of Black S' });
    await expect(drawer.getByText('Opening stock')).toBeVisible();
    await expect(drawer.getByText('+2')).toBeVisible();
    await expect(drawer.getByText('Dashain offer · by Sunita Thapa')).toBeVisible();
    await screenshot(page, 'product-history');
    await expectNoSeriousA11yIssues(page);
  });

  test('add a colour later: only the new cells need a price', async ({ page }) => {
    await createAndOpen(page);
    await page.getByRole('button', { name: 'Add sizes or colours' }).click();
    await page.getByText('Maroon', { exact: true }).click();
    await expect(page.getByText('Already added')).toBeVisible();
    await page.getByLabel('Price Maroon S').fill('1100');
    await screenshot(page, 'product-add-variants');
    await page.getByRole('button', { name: 'Add to product' }).click();

    await expect(page.getByText('Sizes and colours added')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Change price of Maroon S' })).toBeVisible();
  });

  test('edit details; the design code stays fixed', async ({ page }) => {
    const { code } = await createAndOpen(page);
    await page.getByRole('tab', { name: 'Details' }).click();
    await expect(page.getByLabel(/^Design code/)).toHaveValue(code);
    await expect(page.getByLabel(/^Design code/)).toHaveAttribute('readonly');

    const save = page.getByRole('button', { name: 'Save changes' });
    await expect(save).toBeDisabled(); // nothing changed yet
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill(`Ankle leggings ${code}`);
    await save.click();
    await expect(page.getByText('Changes saved')).toBeVisible();
    await expect(
      page.getByRole('heading', { name: `Ankle leggings ${code}`, level: 2 }),
    ).toBeVisible();
    await screenshot(page, 'product-details');
    await expectNoSeriousA11yIssues(page);
  });

  test('a product switched off leaves the list but is kept under "Not on sale"', async ({
    page,
  }) => {
    const { code, name } = await createAndOpen(page);
    await page.getByRole('tab', { name: 'Details' }).click();
    await page.getByRole('switch', { name: /^On sale/ }).click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Changes saved')).toBeVisible();

    await page.goto('/products');
    await page.getByRole('textbox', { name: /^Search by name/ }).fill(code);
    await expect(page.getByRole('heading', { name: 'Nothing matches' })).toBeVisible();
    await page.getByText('Not on sale', { exact: true }).click();
    const item = page.getByRole('list', { name: 'Products' }).getByRole('listitem');
    await expect(item).toContainText(name);
    await expect(item).toContainText('Not on sale');
    await screenshot(page, 'products-not-on-sale');
    await expectNoSeriousA11yIssues(page);
  });

  test('an unknown product says so', async ({ page }) => {
    await page.goto('/products/0193b0a2-7c1e-7d42-9a51-6f0c2e4b9d10');
    await expect(page.getByText('This product was not found.', { exact: false })).toBeVisible();
  });
});
