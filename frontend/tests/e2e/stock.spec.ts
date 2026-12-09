import { expect, test } from '@playwright/test';

import {
  controlsBelowTouchSize,
  createAndOpen,
  expectNoSeriousA11yIssues,
  isPhone,
  logIn,
  screenshot,
} from './helpers';

const isTouch = () => ['phone', 'tablet-touch'].includes(test.info().project.name);

test('stock on the sample shop: figures, filters, an item’s history; light, dark, touch, phone', async ({
  page,
}) => {
  await logIn(page, '/stock');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Stock', level: 2 })).toBeVisible();
  await expect(main.getByText('Pieces in stock', { exact: true })).toBeVisible();
  const list = main.getByRole('list', { name: 'Stock' });
  await expect(list.getByRole('listitem').first()).toBeVisible();
  await screenshot(page, 'stock-list');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  if (!isTouch()) {
    await page.keyboard.press('/');
    await expect(main.getByRole('searchbox', { name: /^Search by name/ })).toBeFocused();
  }

  // Running low: a dropdown on phones, tabs from tablets up.
  if (isPhone()) {
    await main.getByRole('combobox', { name: 'Show' }).click();
    await page.getByRole('option', { name: /^Running low/ }).click();
  } else {
    await main
      .locator('label')
      .filter({ hasText: /^Running low/ })
      .click();
  }
  await expect(main.locator('[aria-busy="true"]')).toHaveCount(0);
  const rows = list.getByRole('row').filter({ has: page.getByText(/^(Low|Out)$/) });
  if ((await list.count()) > 0) await expect(rows.first()).toBeVisible();
  await screenshot(page, 'stock-low');

  await main
    .getByRole('button', { name: /^History of/ })
    .first()
    .click();
  const drawer = page.getByRole('dialog', { name: /^History of/ });
  await expect(drawer.getByRole('columnheader', { name: 'Balance' })).toBeVisible();
  await screenshot(page, 'stock-history');
});

test('a correction with a reason, then a count by scanning, on a new design', async ({ page }) => {
  test.slow(); // creates a product, then corrects and counts it
  await logIn(page);
  const { code, name } = await createAndOpen(page); // Black S, 2 in stock
  const item = `${name} Black · S`;

  await page.goto('/stock');
  const main = page.getByRole('main');
  await main.getByRole('searchbox', { name: /^Search by name/ }).fill(code);
  await expect(main.getByText('Showing 1 of 1')).toBeVisible();
  const row = main
    .getByRole('row')
    .filter({ has: page.getByRole('button', { name: `History of ${item}` }) });
  await expect(row).toContainText('2');

  // Damaged: one taken out, with a note.
  await row.getByRole('button', { name: `Correct stock of ${item}` }).click();
  const dialog = page.getByRole('dialog', { name: 'Correct stock' });
  await expect(dialog.getByText('Torn, stained or faded: taken out of stock.')).toBeVisible();
  await dialog.getByLabel('Note').fill('Torn sleeve');
  await expect(dialog.getByText('In stock after')).toBeVisible();
  await screenshot(page, 'stock-adjust');
  if (isTouch()) expect(await controlsBelowTouchSize(page, '[role=dialog]')).toEqual([]);
  await dialog.getByRole('button', { name: 'Save correction' }).click();
  await expect(page.getByText(`${item}: 1 in stock now`)).toBeVisible();

  // The history says why, and what was left after each change.
  await row.getByRole('button', { name: `History of ${item}` }).click();
  const history = page.getByRole('dialog', { name: `History of ${item}` });
  const damaged = history.getByRole('row').filter({ hasText: 'Damaged: Torn sleeve' });
  await expect(damaged).toContainText('-1');
  await expect(history.getByRole('row').filter({ hasText: 'Opening stock' })).toContainText('+2');
  await page.keyboard.press('Escape');

  // Count: three found on the shelf against one in the books.
  await main.getByRole('link', { name: 'Count stock' }).click();
  await expect(page).toHaveURL(/\/stock\/count$/);
  const scan = main.getByRole('searchbox', { name: 'Scan or search' });
  await scan.fill(code);
  await scan.press('Enter');
  await expect(main.getByText(`${name}, Black · S: 1 counted`)).toBeVisible();
  const more = main.getByRole('button', { name: `One more ${item}` });
  await more.click();
  await more.click();
  await expect(main.getByRole('textbox', { name: `Pieces of ${item}` })).toHaveValue('3');
  await screenshot(page, 'stock-count');
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);
  await expectNoSeriousA11yIssues(page);

  await main.getByRole('button', { name: 'Review differences' }).click();
  const line = main.getByRole('row').filter({ hasText: code });
  await expect(line).toContainText('+2');
  await expect(main.getByText('1 of 1 differ · +2')).toBeVisible();
  await main.getByLabel('Note').fill(`Shelf of ${code}`);
  await screenshot(page, 'stock-count-review');
  await main.getByRole('button', { name: 'Post count' }).click();

  const posted = page.getByRole('dialog', { name: 'Stock count' });
  await expect(posted.getByRole('row').filter({ hasText: code })).toContainText('+2');
  await screenshot(page, 'stock-count-posted');
  await page.keyboard.press('Escape');
  await expect(main.getByText('Nothing counted yet')).toBeVisible();
  await expect(main.getByRole('button', { name: new RegExp(`Shelf of ${code}`) })).toBeVisible();

  await page.goto('/stock');
  await main.getByRole('searchbox', { name: /^Search by name/ }).fill(code);
  await expect(row).toContainText('3');
});
