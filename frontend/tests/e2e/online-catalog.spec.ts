// Phase 4.1: the owner chooses what the online catalog shows, and how (prices, WhatsApp, TikTok).

import { expect, test, type Page } from '@playwright/test';

import {
  controlsBelowTouchSize,
  createAndOpen,
  expectNoSeriousA11yIssues,
  isTouch,
  logIn,
  screenshot,
} from './helpers';

async function settingsCard(page: Page) {
  await page.goto('/catalog');
  await expect(
    page.getByRole('main').getByRole('heading', { name: 'Online catalog', exact: true }),
  ).toBeVisible();
  return page.getByRole('form', { name: 'Settings' });
}

test('the owner turns the catalog on, asks for prices, and sets WhatsApp and TikTok', async ({
  page,
}) => {
  test.slow();
  await logIn(page);
  const settings = await settingsCard(page);
  const on = settings.getByRole('switch', { name: 'Catalog is on' });
  const whatsapp = settings.getByRole('textbox', { name: 'WhatsApp number' });
  const tiktok = settings.getByRole('textbox', { name: 'TikTok profile' });

  // The tests share one database: start from known values.
  await on.uncheck();
  await settings.getByText('Show prices', { exact: true }).click();
  await whatsapp.fill('');
  await tiktok.fill('');
  const save = settings.getByRole('button', { name: 'Save settings' });
  if (await save.isEnabled()) {
    await save.click();
    await expect(page.getByText('Catalog settings saved').first()).toBeVisible();
  }

  // Wrong values are named before anything is sent.
  await whatsapp.fill('081-520123');
  await tiktok.fill('https://instagram.com/femina');
  await save.click();
  await expect(settings.getByText('A Nepali mobile number, for example 985-8021234')).toBeVisible();
  await expect(settings.getByText(/^Paste a link from TikTok/)).toBeVisible();

  await on.check();
  await settings.getByText('Ask for price', { exact: true }).click();
  await whatsapp.fill('+977 985 802 1234');
  await tiktok.fill('https://www.tiktok.com/@femina.kurtha');
  await save.click();
  await expect(page.getByText('Catalog settings saved').last()).toBeVisible();
  await expect(whatsapp).toHaveValue('985-8021234'); // stored as digits, shown as people say it
  await expect(save).toBeDisabled();

  // Kept after a reload: it is the shop's setting, not this browser's.
  await page.reload();
  await expect(settings.getByRole('switch', { name: 'Catalog is on' })).toBeChecked();
  await expect(settings.getByRole('radio', { name: 'Ask for price' })).toBeChecked();
  await screenshot(page, 'catalog-settings');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);
});

test('choose a kurtha for the catalog, with a TikTok video, and find it as Online', async ({
  page,
}) => {
  test.slow();
  await logIn(page);
  const { code, name } = await createAndOpen(page);

  // From the product's Details: shown online, a TikTok video, a description.
  await page.getByRole('tab', { name: 'Details' }).click();
  await page.getByRole('switch', { name: 'Show in the online catalog' }).check();
  const video = page.getByRole('textbox', { name: 'TikTok video' });
  await video.fill('https://youtu.be/kurtha');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText(/^Paste a link from TikTok/)).toBeVisible();
  await video.fill('https://www.tiktok.com/@femina/video/7312');
  await page.getByRole('textbox', { name: 'Description' }).fill('Soft cotton, block print.');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Changes saved')).toBeVisible();
  await screenshot(page, 'product-online');

  // The Online catalog screen lists it as shown; switch it off and on from there.
  await page.goto('/catalog');
  const products = page.getByRole('region', { name: 'Products' });
  await products.getByRole('textbox', { name: 'Search by name or design code' }).fill(code);
  await expect(products.getByRole('listitem')).toHaveCount(1);
  const switchNamed = page.getByRole('switch', { name: `Show ${name} online` });
  const toggle = products.locator(switchNamed);
  // Tap the track, as a person does: Mantine draws it over the hidden input.
  const track = products.locator('label').filter({ has: switchNamed });
  await expect(toggle).toBeChecked();
  await track.click();
  await expect(page.getByText(`${name} is no longer shown online`)).toBeVisible();
  await expect(toggle).not.toBeChecked();
  await track.click();
  await expect(page.getByText(`${name} is shown online`)).toBeVisible();
  await expect(toggle).toBeChecked();
  await products.getByText('Not shown', { exact: true }).click();
  await expect(toggle).toBeHidden();
  await products.getByText('Shown', { exact: true }).click();
  await expect(toggle).toBeVisible();
  await expect(page.getByText(`${name} is shown online`)).toBeHidden(); // toasts off the row
  await screenshot(page, 'catalog-products');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page)).toEqual([]);

  // Products: the badge, and the Online only filter.
  await page.goto('/products');
  await page.getByRole('textbox', { name: /^Search by name/ }).fill(code);
  const card = page.getByRole('listitem').filter({ hasText: name });
  await expect(card.getByText('Online', { exact: true })).toBeVisible();
  await page.getByText('Online only', { exact: true }).click();
  await expect(card).toBeVisible();
  await screenshot(page, 'products-online');
  await page.getByText('Online only', { exact: true }).click();
});
