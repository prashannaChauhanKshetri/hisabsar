// Phase 1F: the counter's bills survive a bad network (plan §16, docs/plans/phase-1f-hardening.md).
// Each test checks what reached the server, from the push requests and answers themselves.

import { expect, test, type Page, type Request, type Response } from '@playwright/test';

import { chooseCounter, createAndOpen, logIn, sellOne } from './helpers';

// The built app (see playwright.config.ts): the dev server does not keep its files on the device.
test.use({ baseURL: 'http://femina.localhost:4173' });

interface PushedSale {
  clientUuid: string;
  billNo: string;
  billedAt: string;
}
interface PushResult {
  clientUuid: string;
  status: 'saved' | 'duplicate' | 'refused';
  billNo: string | null;
}

/** Every bill sent and every answer, as they cross the network. */
function watchPushes(page: Page) {
  const sent: PushedSale[] = [];
  const answers: PushResult[] = [];
  const errors: number[] = [];
  page.on('request', (request: Request) => {
    if (!request.url().endsWith('/sync/push')) return;
    const { sales } = request.postDataJSON() as { sales: PushedSale[] };
    sent.push(...sales);
  });
  page.on('response', async (response: Response) => {
    if (!response.url().endsWith('/sync/push')) return;
    if (!response.ok()) {
      errors.push(response.status());
      return;
    }
    const { results } = (await response.json()) as { results: PushResult[] };
    answers.push(...results);
  });
  return { sent, answers, errors };
}

/** Bills the server holds: each answered once as saved, never refused. */
function savedOnce(answers: PushResult[]) {
  const saved = answers.filter((a) => a.status === 'saved').map((a) => a.clientUuid);
  return {
    saved: new Set(saved).size,
    savedTwice: saved.length - new Set(saved).size,
    refused: answers.filter((a) => a.status === 'refused').length,
  };
}

/** The sequence part of FEM-R1-8384-000123. */
const seq = (billNo: string) => Number(billNo.split('-').at(-1));

async function counterCode(page: Page, code: string) {
  await page.goto('/settings?section=device');
  await page.getByPlaceholder('Choose a counter').click();
  await page.getByRole('option', { name: new RegExp(`^${code} · `) }).click();
}

/** Sell is open with this run's product found, and the app's files are kept on the device. */
async function readyToSell(page: Page, code: string) {
  await page.goto('/sell');
  await page.getByRole('searchbox', { name: 'Find an item' }).fill(code);
  await expect(page.getByRole('button', { name: new RegExp(`Kurtha ${code}`) })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
}

async function everyBillSent(page: Page) {
  await page.getByRole('button', { name: 'Bills to send' }).click();
  const list = page.getByRole('dialog', { name: 'Bills to send' });
  // Loaded when first opened: on a page other than Sell, that can take a moment.
  await expect(list).toBeVisible({ timeout: 15_000 });
  // Perhaps under a new number: tests running at the same time share the counters.
  await expect(list.getByText(/^(Every bill is sent|It was printed as .*)$/).first()).toBeVisible();
  await expect(list.getByText(/^Not accepted/)).toHaveCount(0);
  await list
    .getByRole('button', { name: /^(Close|Done)$/ })
    .first()
    .click();
}

test('the answer to a push is lost: the device sends again and the bill is saved once', async ({
  page,
}) => {
  test.slow();
  await logIn(page);
  const { code } = await createAndOpen(page);
  await chooseCounter(page);
  await page.waitForTimeout(5_500); // the pull leaves out the last few seconds of changes
  await readyToSell(page, code);

  // The first push reaches the server and is saved; its answer is lost on the way back.
  const answers: PushResult[] = [];
  await page.route('**/sync/push', async (route) => {
    const response = await route.fetch();
    const { results } = (await response.json()) as { results: PushResult[] };
    answers.push(...results);
    if (answers.length === results.length) await route.abort('connectionreset');
    else await route.fulfill({ response });
  });
  await sellOne(page, code);

  await expect
    .poll(() => answers.map((a) => a.status), { timeout: 20_000 })
    .toEqual(['saved', 'duplicate']);
  expect(answers[0]?.clientUuid).toBe(answers[1]?.clientUuid);
  await everyBillSent(page);
});

test('the answer to a cash step is lost: it is sent again and counted once', async ({ page }) => {
  test.slow();
  await logIn(page);
  await chooseCounter(page);
  await page.goto('/cash');
  const expected = page.getByText('Cash that should be in the drawer');
  const opening = page.getByRole('heading', { name: 'Open the day' });
  await expect(expected.or(opening)).toBeVisible();
  // The test server's counter is shared by every run: open the day only if nobody has.
  if (await opening.isVisible()) {
    await page.getByRole('textbox', { name: 'Cash in the drawer now' }).fill('1000');
    await page.getByRole('button', { name: 'Open the day' }).click();
    await expect(page.getByText(/^Opened on this device/)).toBeHidden({ timeout: 15_000 });
    const refused = page.getByRole('button', { name: 'Remove' });
    if (await refused.isVisible()) await refused.click();
  }
  await expect(expected).toBeVisible();

  const answers: string[] = [];
  await page.route('**/cash/push', async (route) => {
    const response = await route.fetch();
    const { results } = (await response.json()) as { results: { status: string }[] };
    answers.push(...results.map((r) => r.status));
    if (answers.length === results.length) await route.abort('connectionreset');
    else await route.fulfill({ response });
  });
  const note = `Lost answer ${Math.random().toString(36).slice(2, 8)}`;
  await page.getByRole('button', { name: /^Cash in/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Cash in' });
  await dialog.getByRole('textbox', { name: 'Amount' }).fill('50');
  await dialog.getByRole('textbox', { name: 'Note' }).fill(note);
  await dialog.getByRole('button', { name: 'Save' }).click();

  await expect.poll(() => answers, { timeout: 20_000 }).toEqual(['saved', 'duplicate']);
  const row = page.getByRole('listitem').filter({ hasText: note });
  await expect(row).toHaveCount(1);
  await expect(row).not.toContainText('Waiting to send');
});

test('two tabs on one device send the same bills at the same moment: each is saved once', async ({
  page,
  context,
}) => {
  test.slow();
  await logIn(page);
  const { code } = await createAndOpen(page);
  await chooseCounter(page);
  await page.waitForTimeout(5_500);
  await readyToSell(page, code);
  // Same device, same saved bills. On Home: the bills are sent from any page, and two Sell screens
  // would share one cart.
  const other = await context.newPage();
  await other.goto('/');
  await expect(other.getByRole('button', { name: 'Bills to send' })).toBeVisible();
  const first = watchPushes(page);
  const second = watchPushes(other);

  await context.setOffline(true);
  for (let i = 0; i < 3; i++) await sellOne(page, code);

  // Hold each tab's push until both have sent one, then let both through together.
  const held: (() => Promise<void>)[] = [];
  let release: () => void = () => undefined;
  const bothHeld = new Promise<void>((resolve) => {
    release = resolve;
  });
  await context.route('**/sync/push', async (route) => {
    if (held.length < 2) {
      held.push(() => route.continue());
      if (held.length === 2) release();
      await bothHeld;
      return;
    }
    await route.continue();
  });
  await context.setOffline(false);
  await bothHeld;
  await Promise.all(held.map((go) => go()));

  // Every bill sent has its answer: the later request waits for the first on the server.
  await expect
    .poll(() => first.answers.length + second.answers.length, { timeout: 20_000 })
    .toBe(first.sent.length + second.sent.length);
  expect(first.sent.length).toBeGreaterThan(0);
  expect(second.sent.length).toBeGreaterThan(0);
  const all = [...first.answers, ...second.answers];
  expect(savedOnce(all)).toEqual({ saved: 3, savedTwice: 0, refused: 0 });
  expect([...first.errors, ...second.errors]).toEqual([]);
  expect(all.filter((a) => a.status === 'duplicate').length).toBeGreaterThan(0);
  await everyBillSent(page);
  await everyBillSent(other);
});

test('two counters sell offline at the same time: each keeps its own numbers', async ({
  page,
  context,
  browser,
}) => {
  test.slow();
  await logIn(page);
  const { code } = await createAndOpen(page);
  await chooseCounter(page);
  await page.waitForTimeout(5_500);
  await readyToSell(page, code);

  const { viewport = null, isMobile = false, hasTouch = false } = test.info().project.use;
  const otherContext = await browser.newContext({
    baseURL: 'http://femina.localhost:4173',
    viewport,
    isMobile,
    hasTouch,
  });
  const other = await otherContext.newPage();
  await logIn(other);
  await counterCode(other, 'R2');
  await readyToSell(other, code);

  const r1 = watchPushes(page);
  const r2 = watchPushes(other);
  await context.setOffline(true);
  await otherContext.setOffline(true);
  for (let i = 0; i < 2; i++) {
    await sellOne(page, code);
    await sellOne(other, code);
  }
  await context.setOffline(false);
  await otherContext.setOffline(false);

  await expect.poll(() => savedOnce(r1.answers).saved, { timeout: 20_000 }).toBe(2);
  await expect.poll(() => savedOnce(r2.answers).saved, { timeout: 20_000 }).toBe(2);
  expect(savedOnce(r1.answers)).toEqual({ saved: 2, savedTwice: 0, refused: 0 });
  expect(savedOnce(r2.answers)).toEqual({ saved: 2, savedTwice: 0, refused: 0 });
  // Each device numbered its own bills, one after the other, on its own counter.
  for (const [counter, { sent }] of [
    ['R1', r1],
    ['R2', r2],
  ] as const) {
    const numbers = [...new Set(sent.map((s) => s.billNo))];
    expect(numbers.every((n) => n.includes(`-${counter}-`))).toBe(true);
    expect(seq(numbers[1] ?? '') - seq(numbers[0] ?? '')).toBe(1);
  }
  await everyBillSent(page);
  await everyBillSent(other);
  await otherContext.close();
});

test('eight hours offline: 150 bills and 20 cash steps reach the server once, in order', async ({
  page,
  context,
}) => {
  // About the data, not the screen: once is enough, on the desktop.
  test.skip(test.info().project.name !== 'desktop-light', 'runs on desktop-light only');
  test.setTimeout(15 * 60_000);
  // Before the page opens: while it is being installed, the clock reads 1970 for a moment. The day
  // starts 8.5 hours ago, so its bills end before now: bills dated later than now would sit at the
  // top of every other run's Bills list on this shared test server.
  await page.clock.install({ time: Date.now() - 8.5 * 60 * 60_000 });
  await logIn(page);
  const { code } = await createAndOpen(page);
  await chooseCounter(page);
  await page.goto('/cash');
  const expected = page.getByText('Cash that should be in the drawer');
  const opening = page.getByRole('heading', { name: 'Open the day' });
  await expect(expected.or(opening)).toBeVisible();
  if (await opening.isVisible()) {
    await page.getByRole('textbox', { name: 'Cash in the drawer now' }).fill('1000');
    await page.getByRole('button', { name: 'Open the day' }).click();
    await expect(page.getByText(/^Opened on this device/)).toBeHidden({ timeout: 15_000 });
  }
  await page.waitForTimeout(5_500);
  await readyToSell(page, code);
  const { sent, answers } = watchPushes(page);

  await context.setOffline(true);
  // A busy day (owner's answer H2): 150 bills over 7.5 hours. The clock jumps 1.5 hours after every
  // 30 bills (jumping after each bill makes Playwright's fake clock stall the page now and then).
  for (let i = 0; i < 150; i++) {
    await sellOne(page, code);
    if (i % 30 === 29) await page.clock.fastForward('01:30:00');
  }
  // …and 20 cash steps in the last half hour, on the Cash page (reached inside the app).
  const run = Math.random().toString(36).slice(2, 8);
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await page.getByRole('link', { name: 'Cash & Day close' }).click();
  for (let i = 0; i < 20; i++) {
    await page.getByRole('button', { name: /^Cash in/ }).click();
    const dialog = page.getByRole('dialog', { name: 'Cash in' });
    await dialog.getByRole('textbox', { name: 'Amount' }).fill('10');
    await dialog.getByRole('textbox', { name: 'Note' }).fill(`Eight hours ${run} ${String(i)}`);
    await dialog.getByRole('button', { name: 'Save' }).click();
  }
  await page.clock.fastForward('00:30:00');
  const steps = page.getByRole('listitem').filter({ hasText: `Eight hours ${run}` });
  await expect(steps).toHaveCount(20);
  await expect(steps.filter({ hasText: 'Waiting to send' })).toHaveCount(20);
  expect(sent).toEqual([]);

  await context.setOffline(false);
  await expect.poll(() => savedOnce(answers).saved, { timeout: 120_000 }).toBe(150);
  expect(savedOnce(answers)).toEqual({ saved: 150, savedTwice: 0, refused: 0 });
  // Sent oldest first, numbered one after the other on this device.
  const order = [...new Map(sent.map((s) => [s.clientUuid, s])).values()];
  expect(order.map((s) => s.billedAt)).toEqual(order.map((s) => s.billedAt).toSorted());
  const numbers = order.map((s) => seq(s.billNo));
  expect(numbers).toEqual(numbers.map((_, i) => (numbers[0] ?? 0) + i));
  // The cash steps follow the bills, each once.
  await expect(steps.filter({ hasText: 'Waiting to send' })).toHaveCount(0, { timeout: 60_000 });
  await expect(steps).toHaveCount(20);
});
