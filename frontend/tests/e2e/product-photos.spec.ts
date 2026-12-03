import path from 'node:path';

import { expect, test } from '@playwright/test';

import { createAndOpen, expectNoSeriousA11yIssues, logIn, screenshot } from './helpers';

const fixture = (name: string) => path.join(import.meta.dirname, 'fixtures', name);

test.describe('product photos', () => {
  test.beforeEach(async ({ page }) => {
    await logIn(page, '/products');
  });

  test('add a photo of one colour, see it in the list, delete it', async ({ page }) => {
    const { code, name } = await createAndOpen(page);
    await page.getByRole('tab', { name: 'Photos' }).click();

    // A wrong file is refused at once, before any upload.
    const black = page.getByRole('region', { name: 'Black' });
    const input = black.locator('input[type=file]');
    await input.setInputFiles(fixture('not-a-photo.txt'));
    await expect(
      black.getByText('This file is not a photo we can use.', { exact: false }),
    ).toBeVisible();

    await input.setInputFiles(fixture('kurta.jpg'));
    await expect(page.getByText('Photo added')).toBeVisible();
    await expect(black.getByRole('img', { name: 'Photo of Black 1' })).toBeVisible();
    await screenshot(page, 'product-photos');
    await expectNoSeriousA11yIssues(page);

    await page.goto('/products');
    await page.getByRole('textbox', { name: /^Search by name/ }).fill(code);
    const item = page.getByRole('list', { name: 'Products' }).getByRole('listitem');
    await expect(item).toHaveCount(1); // the search has run
    await expect(item).toContainText(name);
    await expect(item.locator('img')).toBeVisible();

    await item.getByRole('link', { name }).click();
    await page.getByRole('tab', { name: 'Photos' }).click();
    await page.getByRole('button', { name: 'Delete photo of Black 1' }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete photo of Black' });
    await expect(dialog.getByText('This cannot be undone.', { exact: false })).toBeVisible();
    await dialog.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('Photo deleted')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Photo of Black 1' })).toHaveCount(0);
  });
});
