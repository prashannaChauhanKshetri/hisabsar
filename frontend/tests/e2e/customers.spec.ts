import { expect, test } from '@playwright/test';

import { controlsBelowTouchSize, expectNoSeriousA11yIssues, logIn, screenshot } from './helpers';

const isTouch = () => ['phone', 'tablet-touch'].includes(test.info().project.name);

test('add a customer, refuse their phone twice, find them, edit them, print the statement', async ({
  page,
}) => {
  // Printing opens no dialog here: the test reads the sheet that would go to the printer.
  await page.addInitScript(() => {
    window.print = () => undefined;
  });
  await logIn(page, '/customers');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: 'Customers', level: 2 })).toBeVisible();
  const digits = String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const phone = `98${digits}`;
  const name = `Maya Gurung ${digits}`;

  // A new customer: the phone must be a phone, and is saved as digits.
  await main.getByRole('button', { name: 'Add customer' }).first().click();
  const add = page.getByRole('dialog', { name: 'Add customer' });
  await add.getByLabel(/^Name/).fill(name);
  await add.getByLabel(/^Phone/).fill('12345');
  await add.getByRole('button', { name: 'Add customer' }).click();
  await expect(add.getByText('Enter a phone number of 7 to 10 digits.')).toBeVisible();
  await add.getByLabel(/^Phone/).fill(`+977 ${phone.slice(0, 3)}-${phone.slice(3)}`);
  await screenshot(page, 'customer-add');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page, '[role="dialog"]')).toEqual([]);
  await add.getByRole('button', { name: 'Add customer' }).click();
  await expect(add).toBeHidden();

  // One customer per phone number.
  await main.getByRole('button', { name: 'Add customer' }).first().click();
  await add.getByLabel(/^Name/).fill('Someone else');
  await add.getByLabel(/^Phone/).fill(phone);
  await add.getByRole('button', { name: 'Add customer' }).click();
  await expect(add.getByText('Another customer already has this phone number.')).toBeVisible();
  await add.getByRole('button', { name: 'Cancel' }).click();

  // Found by part of the phone number.
  await main.getByRole('searchbox', { name: 'Search name or phone' }).fill(digits.slice(-6));
  await expect(main.getByRole('link', { name: new RegExp(name) })).toContainText('Settled');
  await expect(main.locator('[aria-busy="true"]')).toHaveCount(0); // the search has answered
  await expect(main.getByRole('link', { name: /Maya Gurung/ })).toHaveCount(1);
  await screenshot(page, 'customers');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);
  await main.getByRole('link', { name: new RegExp(name) }).click();

  await expect(main.getByRole('heading', { name, level: 2 })).toBeVisible();
  await expect(main.getByText(`${phone.slice(0, 3)}-${phone.slice(3)}`)).toBeVisible();
  await expect(main.getByText('Nothing on credit yet')).toBeVisible();
  // Nothing owed: nothing to receive.
  await expect(main.getByRole('button', { name: 'Receive payment' })).toHaveCount(0);
  await screenshot(page, 'customer');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);
  await main.getByRole('tab', { name: 'Bills' }).click();
  await expect(main.getByRole('tabpanel').getByText('No bills yet')).toBeVisible();

  await main.getByRole('button', { name: 'Edit' }).first().click();
  const edit = page.getByRole('dialog', { name: `Edit ${name}` });
  await edit.getByLabel('Address').fill('Nepalgunj-5, Banke');
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(edit).toBeHidden();
  await expect(main.getByText('Nepalgunj-5, Banke')).toBeVisible();

  // The statement on A4, ready to hand over.
  await main.getByRole('button', { name: 'Print statement' }).first().click();
  const sheet = page.locator('[data-print-root]');
  await expect(sheet).toContainText(name);
  await expect(sheet).toContainText('Statement on');
  await page.emulateMedia({ media: 'print' });
  await screenshot(page, 'customer-statement-print');
});
