import { expect, test } from '@playwright/test';

import {
  controlsBelowTouchSize,
  createAndOpen,
  expectNoSeriousA11yIssues,
  logIn,
  screenshot,
} from './helpers';

const isTouch = () => ['phone', 'tablet-touch'].includes(test.info().project.name);

test('suppliers and purchases on the sample shop: balances, a statement, a bill', async ({
  page,
}) => {
  await logIn(page, '/suppliers');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Suppliers', level: 2 })).toBeVisible();
  await expect(
    main.getByRole('listitem').first().or(main.getByText('No suppliers yet')),
  ).toBeVisible();
  const kathmandu = main.getByRole('link', { name: /Kathmandu Kurtha Wholesale/ });
  test.skip(
    !(await kathmandu.isVisible()),
    'Needs the sample suppliers: make db-reset migrate sample',
  );
  await screenshot(page, 'suppliers');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  await kathmandu.click();
  await expect(main.getByRole('heading', { name: 'Kathmandu Kurtha Wholesale' })).toBeVisible();
  await expect(main.getByText('Cheque 004512')).toBeVisible();
  await expect(main.getByText('Purchase cancelled')).toBeVisible();
  await screenshot(page, 'supplier-statement');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  await page.goto('/purchases');
  await expect(main.getByText('Bill SK-2290')).toBeVisible();
  await screenshot(page, 'purchases');
  await expectNoSeriousA11yIssues(page);
  await main.getByText('Bill SK-2231').click();
  const drawer = page.getByRole('dialog', { name: 'Bill SK-2231' });
  await expect(drawer.getByText(/^VAT 13/)).toBeVisible();
  await screenshot(page, 'purchase-drawer');
});

test('buy more of a design, part paid; pay the rest; print its labels; cancel it', async ({
  page,
}) => {
  test.slow(); // creates a product and a supplier, then a purchase, a payment and a cancel
  await logIn(page);
  const { code, name } = await createAndOpen(page); // Black S, 2 in stock, no cost yet
  const main = page.getByRole('main');
  const supplier = `Wholesale ${code}`;

  // A new supplier.
  await page.goto('/suppliers');
  await main.getByRole('button', { name: 'Add supplier' }).first().click();
  const add = page.getByRole('dialog', { name: 'Add supplier' });
  await add.getByLabel(/^Name/).fill(supplier);
  await add.getByLabel('PAN').fill('12');
  await add.getByRole('button', { name: 'Add supplier' }).click();
  await expect(add.getByText('A PAN has nine digits.')).toBeVisible();
  await add.getByLabel('PAN').fill('123456789');
  await add.getByRole('button', { name: 'Add supplier' }).click();
  await expect(add).toBeHidden();
  await main.getByRole('searchbox', { name: 'Search name or phone' }).fill(code);
  await main.getByRole('link', { name: new RegExp(supplier) }).click();
  await expect(main.getByRole('heading', { name: supplier, level: 2 })).toBeVisible();
  await expect(main.getByText('Settled')).toBeVisible();

  // New purchase from the supplier's page: the supplier is already chosen.
  await main.getByRole('link', { name: 'New purchase' }).first().click();
  await expect(page).toHaveURL(/\/purchases\/new\?supplier=/);
  await expect(main.getByRole('combobox', { name: /^Supplier/ })).toHaveValue(supplier);
  await main.getByRole('button', { name: 'Review and save' }).click();
  await expect(main.getByText("Type the supplier's bill number.").first()).toBeVisible();
  await main.getByLabel(/^Bill number/).fill(`B-${code}`);
  const scan = main.getByRole('searchbox', { name: /^Scan a tag/ });
  await scan.fill(code);
  await scan.press('Enter');
  await expect(main.getByText(/: 1 on this bill$/)).toBeVisible();
  await main.getByLabel(`Pieces of ${name} Black · S`).fill('5');
  await main.getByLabel(`Cost of one ${name} Black · S`).fill('800');
  await expect(main.getByText('NPR 4,000').first()).toBeVisible();
  await screenshot(page, 'purchase-lines');
  await main
    .locator('label')
    .filter({ hasText: /^Part$/ })
    .click();
  await main.getByLabel('Amount paid').fill('1000');
  await expect(main.getByText('Owed after this bill')).toBeVisible();
  await screenshot(page, 'purchase-new');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  await main.getByRole('button', { name: 'Review and save' }).click();
  const review = page.getByRole('dialog', { name: 'Save this purchase?' });
  await expect(review.getByText('5 pieces go into stock (1 item).')).toBeVisible();
  await expect(review.getByText('No cost yet')).toBeVisible();
  await screenshot(page, 'purchase-review');
  await review.getByRole('button', { name: 'Save purchase' }).click();

  // Saved: the purchase opens; its labels come one per piece.
  const drawer = page.getByRole('dialog', { name: `Bill B-${code}` });
  await expect(drawer.getByText('Paid NPR 1,000')).toBeVisible();
  await drawer.getByRole('link', { name: 'Print labels' }).click();
  await expect(main.getByText(`One label for each piece of bill B-${code}`)).toBeVisible();
  await expect(main.getByText(/^5 labels?/).first()).toBeVisible();

  // Pay the rest from the supplier's page.
  await page.goto('/suppliers');
  await main.getByRole('searchbox', { name: 'Search name or phone' }).fill(code);
  await main.getByRole('link', { name: new RegExp(supplier) }).click();
  await expect(main.getByRole('heading', { name: supplier, level: 2 })).toBeVisible();
  await expect(main.getByText('NPR 3,000').first()).toBeVisible();
  await main.getByRole('button', { name: 'Pay supplier' }).first().click();
  const pay = page.getByRole('dialog', { name: `Pay ${supplier}` });
  await expect(pay.getByText('This settles everything owed.')).toBeVisible();
  await screenshot(page, 'supplier-pay');
  await pay.getByRole('button', { name: 'Save payment' }).click();
  await expect(main.getByText('Settled')).toBeVisible();

  // Entered wrongly after all: cancel it. The pieces go back out; the supplier owes the shop.
  await main
    .getByRole('link', { name: `Bill B-${code}` })
    .first()
    .click();
  const opened = page.getByRole('dialog', { name: `Bill B-${code}` });
  await opened.getByRole('button', { name: 'Cancel purchase' }).click();
  const cancel = page.getByRole('dialog', { name: `Cancel bill B-${code}?` });
  await cancel.getByLabel(/^Why\?/).fill('Wrong design');
  await cancel.getByRole('button', { name: 'Cancel purchase' }).click();
  await expect(opened.getByText('Cancelled: Wrong design')).toBeVisible();
  await page.goto('/suppliers');
  await main.getByRole('searchbox', { name: 'Search name or phone' }).fill(code);
  await expect(main.getByRole('link', { name: new RegExp(supplier) })).toContainText('Owes you');
  await page.goto('/stock');
  await main.getByRole('searchbox', { name: /^Search by name/ }).fill(code);
  await expect(main.getByText('Showing 1 of 1')).toBeVisible();
  await expect(main.getByRole('row', { name: /Black · S/ })).toContainText('2');
});
