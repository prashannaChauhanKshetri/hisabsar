// Phase 4.2: the public catalog a customer opens, rendered by the server (no login, no app).

import { expect, test } from '@playwright/test';

import { createAndOpen, expectNoSeriousA11yIssues, logIn, screenshot } from './helpers';

test('a customer finds a chosen kurtha and asks about it on WhatsApp', async ({ page }) => {
  test.slow();
  await logIn(page);
  const { code, name } = await createAndOpen(page);
  await page.getByRole('tab', { name: 'Details' }).click();
  await page.getByRole('switch', { name: 'Show in the online catalog' }).check();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Changes saved')).toBeVisible();

  // The tests share one database: catalog on, prices shown, a WhatsApp number.
  await page.goto('/catalog');
  const settings = page.getByRole('form', { name: 'Settings' });
  await settings.getByRole('switch', { name: 'Catalog is on' }).check();
  await settings.getByText('Show prices', { exact: true }).click();
  await settings.getByRole('textbox', { name: 'WhatsApp number' }).fill('985-8021234');
  const save = settings.getByRole('button', { name: 'Save settings' });
  if (await save.isEnabled()) {
    await save.click();
    await expect(page.getByText('Catalog settings saved').first()).toBeVisible();
  }

  // The customer's side: the list, newest first.
  await page.goto('/shop');
  const tile = page.getByRole('link', { name: new RegExp(name) });
  await expect(tile).toContainText('NPR 1,000');
  await screenshot(page, 'shop-list');
  await expectNoSeriousA11yIssues(page);

  // One kurtha: choose the size, and the WhatsApp question names it.
  await tile.click();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
  await page.getByRole('link', { name: 'S', exact: true }).click();
  await expect(page.getByRole('link', { name: 'S', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  );
  const ask = page.getByRole('link', { name: 'Ask on WhatsApp' });
  const href = decodeURIComponent((await ask.getAttribute('href')) ?? '').replaceAll('+', ' ');
  expect(href).toContain('https://wa.me/9779858021234');
  expect(href).toContain(`Hello, is ${name} (S) available?`);
  expect(href).toContain(`/shop/${code}`);
  await screenshot(page, 'shop-product');
  await expectNoSeriousA11yIssues(page);

  // In Nepali, with Nepali digits.
  await page.getByRole('link', { name: 'नेपाली' }).click();
  await expect(page.getByText('NPR १,०००')).toBeVisible();
});
