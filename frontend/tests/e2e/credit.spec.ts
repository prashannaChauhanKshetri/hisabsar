import { expect, type Page, test } from '@playwright/test';

import {
  chooseCounter,
  controlsBelowTouchSize,
  createAndOpen,
  expectNoSeriousA11yIssues,
  isPhone,
  logIn,
  screenshot,
} from './helpers';

// The built app (see playwright.config.ts): the dev server does not keep its files on the device.
test.use({ baseURL: 'http://femina.localhost:4173' });

const isTouch = () => ['phone', 'tablet-touch'].includes(test.info().project.name);

async function addToCart(page: Page, code: string, times: number) {
  await page.getByRole('searchbox', { name: 'Find an item' }).fill(code);
  const product = page.getByRole('button', { name: new RegExp(`^Kurtha ${code}`) });
  for (let i = 0; i < times; i++) await product.click();
  // The cart bar ("2 items · NPR 2,000 · Pay") opens the cart on a phone.
  if (isPhone()) await page.getByRole('button', { name: /· Pay$/ }).click();
}

/** The day must be open to take money in. The test server's counter is shared by every run. */
async function openTheDay(page: Page) {
  const expected = page.getByText('Cash that should be in the drawer');
  const opening = page.getByRole('heading', { name: 'Open the day' });
  await expect(expected.or(opening)).toBeVisible();
  if (await opening.isVisible()) {
    await page.getByRole('textbox', { name: 'Cash in the drawer now' }).fill('1000');
    await page.getByRole('button', { name: 'Open the day' }).click();
    await expect(page.getByText(/^Opened on this device/)).toBeHidden({ timeout: 15_000 });
    const refused = page.getByRole('button', { name: 'Remove' });
    if (await refused.isVisible()) await refused.click();
  }
  await expect(expected).toBeVisible();
}

test('credit: sold offline to a new customer, a piece returned, the rest paid at the counter', async ({
  page,
  context,
}) => {
  test.slow(); // creates a product, waits for the device to pull it, and goes offline and back
  await page.addInitScript(() => {
    window.print = () => undefined;
  });
  const digits = String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const phone = `98${digits}`;
  const name = `Sita Sharma ${digits}`;

  await logIn(page);
  const { code } = await createAndOpen(page);
  await chooseCounter(page);
  // The pull leaves out the last few seconds of changes (they may still be committing).
  await page.waitForTimeout(5_500);
  await page.goto('/sell');
  await page.getByRole('searchbox', { name: 'Find an item' }).fill(code);
  await expect(page.getByRole('button', { name: new RegExp(`Kurtha ${code}`) })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);

  // No internet: a new customer and a bill on credit, both kept on the device.
  await context.setOffline(true);
  await page.reload();
  await addToCart(page, code, 2);
  await page.getByRole('button', { name: /^Pay NPR/ }).click();
  const checkout = page.getByRole('dialog', { name: 'Checkout' });
  await checkout.getByText('Credit', { exact: true }).click();
  await expect(checkout.getByText('Credit needs the customer’s name and phone.')).toBeVisible();
  await checkout.getByRole('button', { name: 'Choose customer' }).click();
  const picker = page.getByRole('dialog', { name: 'Customer' });
  await picker.getByRole('button', { name: 'New customer' }).click();
  await picker.getByLabel(/^Name/).fill(name);
  await picker.getByLabel(/^Phone/).fill(phone);
  await picker.getByRole('button', { name: 'Add and choose' }).click();
  await expect(picker).toBeHidden();

  // Part paid now, the rest on credit.
  if (isTouch()) {
    const pad = checkout.getByRole('group', { name: 'Number pad' });
    for (const key of ['5', '00'])
      await pad.getByRole('button', { name: key, exact: true }).click();
  } else {
    await checkout.getByRole('textbox', { name: /^Paid now/ }).fill('500');
  }
  await expect(checkout.getByText(`${name} will owe NPR 1,500 after this bill`)).toBeVisible();
  await screenshot(page, 'checkout-credit');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page, '[role=dialog]')).toEqual([]);
  await checkout.getByRole('button', { name: /^Complete sale/ }).click();
  await expect(checkout.getByRole('heading', { name: 'Bill saved' })).toBeVisible();
  await expect(checkout.getByText(`On credit for ${name}`)).toBeVisible();
  await checkout.getByRole('button', { name: 'New sale' }).click();

  // The next bill for them shows what they owe, as this counter knows it.
  await addToCart(page, code, 1);
  await page.getByRole('button', { name: /^Customer( F6)?$/ }).click();
  await picker.getByRole('searchbox', { name: 'Name or phone' }).fill(digits.slice(-6));
  await picker.getByRole('button', { name: new RegExp(name) }).click();
  const chip = page.getByRole('button', { name: `Customer ${name}: change` });
  await expect(chip).toContainText('Owes');
  await expect(chip).toContainText('NPR 1,500');
  await screenshot(page, 'sell-customer-chip');
  await expectNoSeriousA11yIssues(page);
  await page.getByRole('button', { name: 'No customer on this bill' }).click();
  await page.getByRole('button', { name: /^Remove Kurtha/ }).click();

  // Back online: the customer goes ahead of the bill that names them.
  const sent = page.waitForResponse(/sync\/push/);
  await context.setOffline(false);
  const answer = (await (await sent).json()) as {
    customers: { status: string }[];
    results: { status: string }[];
  };
  expect(answer.customers.map((c) => c.status)).toEqual(['saved']);
  expect(answer.results.map((r) => r.status)).toEqual(['saved']);

  // The customer's page: what they owe, and the statement.
  await page.goto('/customers');
  const main = page.getByRole('main');
  await main.getByRole('searchbox', { name: 'Search name or phone' }).fill(digits.slice(-6));
  await main.getByRole('link', { name: new RegExp(name) }).click();
  await expect(main.getByRole('heading', { name, level: 2 })).toBeVisible();
  await expect(main.getByText('NPR 1,500').first()).toBeVisible();
  await screenshot(page, 'customer-statement-lines');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  // One piece back: NPR 1,000 comes off what they owe, nothing is given back.
  await main.getByRole('tab', { name: 'Bills' }).click();
  await main.getByRole('tabpanel').getByRole('link').first().click();
  const bill = page.getByRole('dialog').filter({ hasText: `For ${name}` });
  await expect(bill).toBeVisible();
  await bill.getByRole('button', { name: 'Return items' }).click();
  const back = page.getByRole('dialog', { name: /^Return from / });
  await back.getByRole('button', { name: new RegExp(`^One more Kurtha ${code}`) }).click();
  await expect(back.getByText(`Off what ${name} owes: NPR 1,000`)).toBeVisible();
  await expect(back.getByText(/cannot be exchanged/)).toBeVisible();
  await expect(back.getByRole('button', { name: 'Exchange' })).toHaveCount(0);
  await expect(back.getByText(/in cash\.$/)).toHaveCount(0); // no money goes back
  await screenshot(page, 'bill-return-credit');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page, '[role=dialog]')).toEqual([]);
  await back.getByRole('button', { name: 'Take back' }).click();
  await expect(back).toBeHidden();
  await bill.getByRole('button', { name: 'Print slip' }).click();
  const slip = page.locator('[data-print-root]');
  await expect(slip).toContainText('Taken off what is owed');
  await expect(slip).toContainText(`${phone.slice(0, 3)}-${phone.slice(3)}`);

  // The rest is paid at the counter, in cash.
  await page.goto('/cash');
  await openTheDay(page);
  await page.getByRole('button', { name: /^Receive credit/ }).click();
  const choose = page.getByRole('dialog', { name: 'Customer' });
  await choose.getByRole('searchbox', { name: 'Name or phone' }).fill(digits.slice(-6));
  await choose.getByRole('button', { name: new RegExp(name) }).click();
  const receive = page.getByRole('dialog', { name: 'Receive credit' });
  await expect(receive.getByRole('textbox', { name: /^Amount received/ })).toHaveValue('NPR 500');
  await screenshot(page, 'cash-receive-credit');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page, '[role=dialog]')).toEqual([]);
  await receive.getByRole('button', { name: 'Save payment' }).click();
  await expect(receive).toBeHidden();
  const row = page.getByRole('listitem').filter({ hasText: 'Credit received' }).first();
  await expect(row).toBeVisible();
  await expect(page.getByText('Credit received').first()).toBeVisible();
  await screenshot(page, 'cash-credit-received');

  // Sent, and settled.
  await expect
    .poll(
      async () => {
        await page.goto('/customers');
        await main.getByRole('searchbox', { name: 'Search name or phone' }).fill(digits.slice(-6));
        return main.getByRole('link', { name: new RegExp(name) }).innerText();
      },
      { timeout: 20_000 },
    )
    .toContain('Settled');
});
