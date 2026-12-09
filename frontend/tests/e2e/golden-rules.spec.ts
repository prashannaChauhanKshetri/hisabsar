// Plan §12.5, the 8 golden rules: what 3E added, on every device. The screenshots are the evidence
// in docs/golden-rules.md.

import { expect, test, type Page } from '@playwright/test';

import {
  chooseCounter,
  createAndOpen,
  expectNoSeriousA11yIssues,
  isPhone,
  isTouch,
  logIn,
  screenshot,
} from './helpers';

/** A new product, this browser on counter R1, and Sell open with the product on the device. */
async function sellReady(page: Page) {
  await logIn(page);
  const product = await createAndOpen(page);
  await chooseCounter(page);
  // The pull leaves out the last few seconds of changes (they may still be committing).
  await page.waitForTimeout(5_500);
  await page.goto('/sell');
  return product;
}

async function addToCart(page: Page, code: string) {
  await page.getByRole('searchbox', { name: 'Find an item' }).fill(code);
  await page.getByRole('button', { name: new RegExp(`Kurtha ${code}`) }).click();
  if (isPhone()) await page.getByRole('button', { name: /· Pay$/ }).click();
}

test('rule 6: a removed cart line can be put back for a few seconds', async ({ page }) => {
  test.slow();
  const { code, name } = await sellReady(page);
  await addToCart(page, code);

  await page.getByRole('button', { name: `Remove ${name}` }).click();
  const strip = page.getByRole('status').filter({ hasText: `Removed ${name}.` });
  await expect(strip).toBeVisible();
  await expect(page.getByText('The cart is empty')).toBeVisible();
  await screenshot(page, 'rule6-undo');
  await expectNoSeriousA11yIssues(page);
  await strip.getByRole('button', { name: /^Undo/ }).click();
  await expect(page.getByRole('textbox', { name: `Quantity of ${name}` })).toHaveValue('1');
  await expect(strip).toBeHidden();

  // Left alone, the chance to undo goes after five seconds.
  await page.getByRole('button', { name: `Remove ${name}` }).click();
  await expect(page.getByText(`Removed ${name}.`)).toBeVisible();
  await expect(page.getByText(`Removed ${name}.`)).toBeHidden({ timeout: 8_000 });
});

test('rule 2: + and − change the last line, Ctrl+D opens the bill discount', async ({ page }) => {
  test.skip(isTouch(), 'keyboard shortcuts are for desktops and laptops');
  test.slow();
  const { code, name } = await sellReady(page);
  await addToCart(page, code);
  const search = page.getByRole('searchbox', { name: 'Find an item' });
  const qty = page.getByRole('textbox', { name: `Quantity of ${name}` });

  // From the empty search box, where the cursor waits after a scan.
  await search.fill('');
  await search.press('+');
  await expect(qty).toHaveValue('2');
  await expect(search).toHaveValue('');
  await search.press('-');
  await search.press('-');
  await expect(qty).toHaveValue('1');
  // In a search that has text, + is just typed.
  await search.fill('A');
  await search.press('+');
  await expect(search).toHaveValue('A+');
  await expect(qty).toHaveValue('1');

  await search.fill('');
  await page.keyboard.press('ControlOrMeta+d');
  const discount = page.getByRole('dialog').filter({ hasText: 'Bill discount' });
  await expect(discount.getByRole('textbox', { name: 'Amount' })).toBeVisible();
  await screenshot(page, 'rule2-discount-key');
  await page.keyboard.press('Escape');

  // Hints sit on the buttons, here the stepper of the line + and − change.
  await page.getByRole('button', { name: `One more ${name}` }).hover();
  await expect(page.getByRole('tooltip')).toContainText('+');
  await screenshot(page, 'rule2-key-hints');
});

test('rules 2 and 4: send the bill on WhatsApp, then find the product under Recent', async ({
  page,
}) => {
  test.slow();
  const { code, name } = await sellReady(page);
  const digits = String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const phone = `98${digits}`;
  const customer = `Golden ${code}`;

  await addToCart(page, code);
  await page.getByRole('button', { name: /^Customer( F6)?$/ }).click();
  const picker = page.getByRole('dialog', { name: 'Customer' });
  await picker.getByRole('button', { name: 'New customer' }).click();
  await picker.getByLabel(/^Name/).fill(customer);
  await picker.getByLabel(/^Phone/).fill(phone);
  await picker.getByRole('button', { name: 'Add and choose' }).click();
  await expect(picker).toBeHidden();

  await page.getByRole('button', { name: /^Pay NPR/ }).click();
  const checkout = page.getByRole('dialog', { name: 'Checkout' });
  await checkout.getByRole('button', { name: 'NPR 1,000', exact: true }).click();
  await checkout.getByRole('button', { name: /^Complete sale/ }).click();
  await expect(checkout.getByRole('heading', { name: 'Bill saved' })).toBeVisible();

  const whatsapp = checkout.getByRole('link', { name: 'Send on WhatsApp' });
  const href = (await whatsapp.getAttribute('href')) ?? '';
  expect(href.startsWith(`https://wa.me/977${phone}?text=`)).toBe(true);
  const text = decodeURIComponent(href.split('?text=')[1] ?? '');
  expect(text).toContain(`${name} (S, Black) ${code}`);
  expect(text).toContain('*Total: NPR 1,000*');
  await screenshot(page, 'rule4-sale-done');
  await expectNoSeriousA11yIssues(page);
  await checkout.getByRole('button', { name: 'New sale' }).click();

  await page.getByRole('button', { name: 'Recent', exact: true }).click();
  const tiles = page
    .getByRole('list')
    .filter({ has: page.getByRole('button', { name: /Kurtha/ }) });
  await expect(tiles.getByRole('button').first()).toContainText(name);
  await screenshot(page, 'rule2-recent');
});

test('rule 3: nothing found offers to add the product, and back returns to the cart', async ({
  page,
}) => {
  test.slow();
  const { code, name } = await sellReady(page);
  await addToCart(page, code);
  if (isPhone()) await page.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('searchbox', { name: 'Find an item' }).fill('no such kurtha');
  await expect(page.getByText('Nothing matches “no such kurtha”')).toBeVisible();
  await screenshot(page, 'rule3-not-found');
  await page.getByRole('link', { name: 'Add a product' }).click();
  await expect(page).toHaveURL(/\/products\/new$/);

  // Rule 7: back always works, and the cart is as it was.
  await page.goBack();
  await expect(page).toHaveURL(/\/sell$/);
  if (isPhone()) await page.getByRole('button', { name: /· Pay$/ }).click();
  await expect(page.getByRole('textbox', { name: `Quantity of ${name}` })).toHaveValue('1');
});

test('rule 8: a list keeps its search and filters after opening an item', async ({ page }) => {
  test.slow();
  await logIn(page);
  const { code, name } = await createAndOpen(page);
  await page.goBack();
  const search = page.getByRole('textbox', { name: /^Search by name/ });
  await expect(search).toHaveValue(code);

  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
  await page.goBack();
  await expect(search).toHaveValue(code);
  await expect(page.getByRole('link', { name })).toBeVisible();
  await screenshot(page, 'rule8-list-remembers');
});
