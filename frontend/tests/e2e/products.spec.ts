import { expect, test } from '@playwright/test';

import { expectNoSeriousA11yIssues, logIn, screenshot } from './helpers';

// Runs against the real API and a shared database, so every run needs its own design code.
function uniqueCode() {
  return `E2E-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
}

test.describe('products', () => {
  test.beforeEach(async ({ page }) => {
    await logIn(page, '/products');
  });

  test('add a product with sizes × colours, then find it', async ({ page }) => {
    const code = uniqueCode();
    await page.getByRole('link', { name: 'Add product' }).first().click();
    await expect(page.getByRole('heading', { name: 'New product' })).toBeVisible();

    await page.getByLabel(/^Design code/).fill(code);
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill(`Cotton kurta ${code}`);
    await page.getByRole('combobox', { name: 'Category' }).click();
    await page.getByRole('option', { name: 'Indian Kurtha' }).click();
    // Fabric suggests the common ones and also takes free text.
    await page.getByRole('combobox', { name: 'Fabric' }).fill('Ray');
    await page.getByRole('option', { name: 'Rayon' }).click();
    for (const option of ['S', 'M', 'Black', 'Maroon']) {
      await page.getByText(option, { exact: true }).click();
    }

    // Two sizes × two colours = four cells, none priced yet: Save waits.
    const save = page.getByRole('button', { name: 'Save product' });
    await expect(page.getByText('4 cells have no price yet')).toBeVisible();
    await expect(save).toBeDisabled();

    await page.getByLabel('Same price for all').fill('1500');
    await page.getByRole('button', { name: 'Fill all' }).click();
    await page.getByLabel('Stock Maroon M').fill('3');
    await expect(save).toBeEnabled();
    await screenshot(page, 'product-new');
    await expectNoSeriousA11yIssues(page);

    await save.click();
    await expect(page).toHaveURL(/\/products$/);
    await expect(page.getByText('Product saved')).toBeVisible();

    await page.getByRole('textbox', { name: /^Search by name/ }).fill(code);
    // Only the new product is left once the search has run.
    const items = page.getByRole('list', { name: 'Products' }).getByRole('listitem');
    await expect(items).toHaveCount(1);
    await expect(items).toContainText(`Cotton kurta ${code}`);
    await expect(items).toContainText(`${code} · Rayon`);
    await expect(items).toContainText('NPR 1,500');
    await expect(items).toContainText('3 in stock · 4 variants');
    await screenshot(page, 'products');
    await expectNoSeriousA11yIssues(page);
  });

  test('a design code can be used once', async ({ page }) => {
    const code = uniqueCode();
    for (const attempt of [1, 2]) {
      await page.goto('/products/new');
      await page.getByLabel(/^Design code/).fill(code);
      await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Plain leggings');
      await page.getByLabel('Price', { exact: true }).fill('450');
      await page.getByRole('button', { name: 'Save product' }).click();
      if (attempt === 1) await expect(page).toHaveURL(/\/products$/);
    }
    await expect(
      page.getByText('This design code is already used by another product.'),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/products\/new$/);
  });

  test('search with no match says so', async ({ page }) => {
    await page.getByRole('textbox', { name: /^Search by name/ }).fill('no-such-design-xyz');
    await expect(page.getByRole('heading', { name: 'Nothing matches' })).toBeVisible();
  });

  test('touch: every control on the new-product form is at least 48 × 48 px', async ({
    page,
  }, info) => {
    test.skip(!['tablet-touch', 'phone'].includes(info.project.name), 'Touch devices only');
    await page.goto('/products/new');
    await page.getByText('S', { exact: true }).click();
    // Chips are a hidden checkbox followed by the label people actually press.
    const controls = page.locator(
      'main :is(button, input:not([type=checkbox]), input[type=checkbox] + label)',
    );
    const tooSmall: string[] = [];
    for (const control of await controls.all()) {
      if (!(await control.isVisible())) continue;
      const box = await control.boundingBox();
      if (box && (box.height < 48 || box.width < 48)) {
        const name =
          (await control.getAttribute('aria-label')) ??
          (await control.getAttribute('placeholder')) ??
          (await control.innerText());
        tooSmall.push(`${name.trim()} ${Math.round(box.width)}×${Math.round(box.height)}`);
      }
    }
    expect(tooSmall).toEqual([]);
  });
});
