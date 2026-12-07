import { expect, test } from '@playwright/test';

import { controlsBelowTouchSize, expectNoSeriousA11yIssues, logIn, screenshot } from './helpers';

const isTouch = () => ['phone', 'tablet-touch'].includes(test.info().project.name);

function csv(...rows: string[]) {
  const header = 'Design code,Name,Category,Size,Colour,Price,Cost,Stock,Barcode';
  return {
    name: 'products.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from([header, ...rows].join('\n')),
  };
}

test('import products: template, a problem explained, fixed, imported', async ({ page }) => {
  // Every run imports its own design code: the test server is shared by every run.
  const code = `IMP-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  await logIn(page);
  await page.goto('/products');
  await page.getByRole('link', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Import products' })).toBeVisible();
  const template = await page.request.get('/api/v1/products/import/template?kind=xlsx');
  expect(template.status()).toBe(200);
  await screenshot(page, 'import-start');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  const input = page.locator('input[type=file]');
  await input.setInputFiles(
    csv(
      `${code},Import kurtha,Kurtha,M,Maroon,"2,450",1500,3,`,
      `${code},,,L,Maroon,2450.50,1500,2,`,
    ),
  );
  const problems = page.getByRole('table').filter({ hasText: 'Problem' });
  await expect(
    problems.getByRole('row').filter({ hasText: 'Must be a whole number' }),
  ).toContainText('Price');
  await expect(page.getByText('1 problem. Fix it in the file and upload it again.')).toBeVisible();
  const importButton = page.getByRole('button', { name: /^Import \d+ size/ });
  await expect(importButton).toBeDisabled();
  await screenshot(page, 'import-problems');
  await expectNoSeriousA11yIssues(page);

  await input.setInputFiles(
    csv(`${code},Import kurtha,Kurtha,M,Maroon,"2,450",1500,3,`, `${code},,,L,Maroon,2450,1500,2,`),
  );
  await expect(page.getByText(/problem/)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Import 2 sizes and colours' })).toBeEnabled();
  await screenshot(page, 'import-preview');
  await page.getByRole('button', { name: 'Import 2 sizes and colours' }).click();

  await expect(page.getByRole('heading', { name: 'Imported' })).toBeVisible();
  await expect(
    page.getByText('1 new product, 2 sizes and colours, 5 pieces of opening stock.'),
  ).toBeVisible();
  await screenshot(page, 'import-done');
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  await page.getByRole('link', { name: 'See products' }).click();
  await page.getByRole('textbox', { name: /^Search by name/ }).fill(code);
  // The code is this run's own: the product found is the one just imported.
  await expect(page.getByText(code)).toBeVisible();
});
