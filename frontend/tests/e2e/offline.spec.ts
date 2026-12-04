import { expect, test, type Page } from '@playwright/test';

import { chooseCounter, createAndOpen, logIn, screenshot } from './helpers';

// The built app (see playwright.config.ts): the dev server does not keep its files on the device.
test.use({ baseURL: 'http://femina.localhost:4173' });

const isPhone = () => test.info().project.name === 'phone';

async function sellOne(page: Page, code: string) {
  await page.getByRole('searchbox', { name: 'Find an item' }).fill(code);
  await page.getByRole('button', { name: new RegExp(`Kurtha ${code}`) }).click();
  if (isPhone()) await page.getByRole('button', { name: /1 item/ }).click();
  await page.getByRole('button', { name: /^Pay NPR/ }).click();
  const checkout = page.getByRole('dialog', { name: 'Checkout' });
  await checkout.getByRole('button', { name: 'NPR 1,000', exact: true }).click();
  await checkout.getByRole('button', { name: /^Complete sale/ }).click();
  await expect(checkout.getByRole('heading', { name: 'Bill saved' })).toBeVisible();
  await checkout.getByRole('button', { name: 'New sale' }).click();
}

test('opens and sells with no internet, then sends each bill once', async ({ page, context }) => {
  test.slow(); // creates a product and waits for the device to pull it
  const saved: string[] = [];
  page.on('response', async (response) => {
    if (!response.url().endsWith('/sync/push')) return;
    const { results } = (await response.json()) as {
      results: { clientUuid: string; status: string }[];
    };
    for (const r of results) saved.push(`${r.status} ${r.clientUuid}`);
  });

  await logIn(page);
  const { code } = await createAndOpen(page);
  await chooseCounter(page);
  // The pull leaves out the last few seconds of changes (they may still be committing).
  await page.waitForTimeout(5_500);
  await page.goto('/sell');
  await page.getByRole('searchbox', { name: 'Find an item' }).fill(code);
  await expect(page.getByRole('button', { name: new RegExp(`Kurtha ${code}`) })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);

  await context.setOffline(true);
  await page.reload();
  await sellOne(page, code);
  await page.reload();
  await sellOne(page, code);
  await expect(page.getByText('Offline — billing still works')).toBeAttached();

  // Any other page says it needs the internet, and offers the way back.
  await page.goto('/products');
  await expect(page.getByRole('heading', { name: 'This page could not load' })).toBeVisible();
  await screenshot(page, 'offline-other-page');
  await page.getByRole('link', { name: 'Open Sell' }).click();
  await expect(page.getByRole('searchbox', { name: 'Find an item' })).toBeVisible();
  expect(saved).toEqual([]);

  await context.setOffline(false);
  await expect.poll(() => saved.length, { timeout: 15_000 }).toBe(2);
  expect(saved.every((s) => s.startsWith('saved '))).toBe(true);
  expect(new Set(saved).size).toBe(2);
  await expect(page.getByText('Online', { exact: true })).toBeAttached();
});

test('after 12 hours without the server, Sell asks for the internet', async ({ page, context }) => {
  await logIn(page);
  await chooseCounter(page);
  await page.goto('/sell');
  await expect(page.getByRole('searchbox', { name: 'Find an item' })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);

  // The page stays open past the limit.
  await page.clock.install();
  await page.reload();
  await expect(page.getByRole('searchbox', { name: 'Find an item' })).toBeVisible();
  await page.clock.fastForward('12:01:00');
  const limit = page.getByRole('heading', { name: 'Connect to the internet to keep selling' });
  await expect(limit).toBeVisible();
  await screenshot(page, 'offline-too-long');

  // Back online, it opens by itself.
  await context.setOffline(false);
  await expect(page.getByRole('searchbox', { name: 'Find an item' })).toBeVisible();
});
