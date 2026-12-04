import { expect, test, type Page } from '@playwright/test';

import {
  chooseCounter,
  controlsBelowTouchSize,
  createAndOpen,
  expectNoSeriousA11yIssues,
  logIn,
  screenshot,
} from './helpers';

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
});

test('two devices on one counter: the second bill gets a new number and a reprint', async ({
  page,
  context,
  browser,
}) => {
  test.slow();
  await logIn(page);
  const { code } = await createAndOpen(page);
  await chooseCounter(page);
  await page.waitForTimeout(5_500);
  await page.goto('/sell');
  const product = page.getByRole('button', { name: new RegExp(`Kurtha ${code}`) });
  await page.getByRole('searchbox', { name: 'Find an item' }).fill(code);
  await expect(product).toBeVisible();

  // This device goes offline; another one, also R1, sells meanwhile and takes the next number.
  await context.setOffline(true);
  const { viewport = null, isMobile = false, hasTouch = false } = test.info().project.use;
  const other = await browser.newContext({
    baseURL: 'http://femina.localhost:4173',
    viewport,
    isMobile,
    hasTouch,
  });
  const otherPage = await other.newPage();
  await logIn(otherPage);
  await chooseCounter(otherPage);
  await otherPage.goto('/sell');
  const sent = otherPage.waitForResponse(/sync\/push/);
  await sellOne(otherPage, code);
  await sent;
  await other.close();

  await sellOne(page, code);
  await context.setOffline(false);
  await expect(page.getByText('1 bill needs attention')).toBeAttached({ timeout: 15_000 });

  await page.getByRole('button', { name: 'Bills to send' }).click();
  const list = page.getByRole('dialog', { name: 'Bills to send' });
  await expect(list.getByText(/another device had already used that number/)).toBeVisible();
  await screenshot(page, 'bills-renumbered');
  await expectNoSeriousA11yIssues(page);
  if (test.info().project.use.hasTouch)
    expect(await controlsBelowTouchSize(page, '[role=dialog]')).toEqual([]);

  // The reprint carries the new number.
  const newNumber = (await list.getByText(/^[A-Z0-9]+-R1-\d{4}-\d{6}$/).textContent()) ?? '';
  await page.evaluate(() => {
    window.print = () => undefined;
  });
  await list.getByRole('button', { name: 'Print bill' }).click();
  await expect(page.locator('[data-print-root]')).toContainText(newNumber);
  await list.getByRole('button', { name: 'Done' }).click();
  await expect(list.getByRole('heading', { name: 'Every bill is sent' })).toBeVisible();
});

test('a refused bill says why, blocks nothing, and can be tried again', async ({ page }) => {
  test.slow();
  await logIn(page);
  const { code } = await createAndOpen(page);
  await chooseCounter(page);
  await page.waitForTimeout(5_500);
  await page.goto('/sell');
  await page.route('**/sync/push', async (route) => {
    const { sales } = route.request().postDataJSON() as { sales: { clientUuid: string }[] };
    await route.fulfill({
      json: {
        results: sales.map((s) => ({
          clientUuid: s.clientUuid,
          status: 'refused',
          saleId: null,
          billNo: null,
          code: 'unknown_variant',
        })),
      },
    });
  });
  await sellOne(page, code);
  await expect(page.getByText('1 bill needs attention')).toBeAttached();

  await page.getByRole('button', { name: 'Bills to send' }).click();
  const list = page.getByRole('dialog', { name: 'Bills to send' });
  await expect(list.getByText('Not accepted: an item on it is not in this shop.')).toBeVisible();
  await screenshot(page, 'bills-refused');

  await page.unroute('**/sync/push');
  await list.getByRole('button', { name: 'Try again' }).click();
  await expect(list.getByText('Not accepted: an item on it is not in this shop.')).toBeHidden();
});

test('logging out waits until every bill is sent', async ({ page }) => {
  test.slow();
  await logIn(page);
  const { code } = await createAndOpen(page);
  await chooseCounter(page);
  await page.waitForTimeout(5_500);
  await page.goto('/sell');
  await page.route('**/sync/push', (route) => route.abort());
  await sellOne(page, code);

  await page.goto('/settings?section=account');
  const logOut = page.getByRole('main').getByRole('button', { name: 'Log out' });
  await logOut.click();
  await expect(page.getByText(/^1 bill is not sent yet/)).toBeVisible();

  await page.unroute('**/sync/push');
  const sent = page.waitForResponse(/sync\/push/);
  await page.reload();
  await (await sent).finished();
  // Sent, perhaps under a new number: tests running at the same time share counter R1.
  await page.getByRole('button', { name: 'Bills to send' }).click();
  const list = page.getByRole('dialog', { name: 'Bills to send' });
  await expect(list.getByText(/^(Every bill is sent|It was printed as .*)$/)).toBeVisible();
  await list.getByRole('button', { name: 'Close' }).click();
  await logOut.click();
  await expect(page).toHaveURL(/\/login/);
});

test('after 12 hours without the server, Sell asks for the internet', async ({ page, context }) => {
  // Before the page opens: while it is being installed, the clock reads 1970 for a moment.
  await page.clock.install();
  await logIn(page);
  await chooseCounter(page);
  await page.goto('/sell');
  await expect(page.getByRole('searchbox', { name: 'Find an item' })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);

  // The page stays open past the limit.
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
