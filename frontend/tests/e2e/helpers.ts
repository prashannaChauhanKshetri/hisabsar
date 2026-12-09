// Shared by every end-to-end spec: login, screenshots for review, and the accessibility scan.

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** Saved for human review (plan: "UI changes have Playwright screenshots"), not pixel-compared yet. */
export async function screenshot(page: Page, name: string) {
  await page.screenshot({
    path: `tests/e2e/screenshots/${test.info().project.name}/${name}.png`,
    animations: 'disabled',
  });
}

/** WCAG 2.1 AA scan; serious and critical violations fail the test. */
export async function expectNoSeriousA11yIssues(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);
}

/** Demo owner from src/mocks/fixtures.ts (mock API, dev only). */
export const OWNER = { email: 'owner@femina.test', password: 'femina-demo-2083' };

export async function logIn(page: Page, path = '/') {
  await page.goto(path);
  await page.getByLabel(/^Email/).fill(OWNER.email);
  await page.getByLabel(/^Password/).fill(OWNER.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((url) => url.pathname !== '/login');
}

/** Makes this browser counter R1. */
export async function chooseCounter(page: Page) {
  await page.goto('/settings?section=device');
  await page.getByPlaceholder('Choose a counter').click();
  await page.getByRole('option', { name: /^R1 · / }).click();
}

/** A one-size, one-colour product (Black S, NPR 1,000, 2 in stock), opened from the list. */
export async function createAndOpen(page: Page) {
  const code = `E2E-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
  const name = `Kurtha ${code}`;
  await page.goto('/products/new');
  await page.getByLabel(/^Design code/).fill(code);
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
  await page.getByText('S', { exact: true }).click();
  await page.getByText('Black', { exact: true }).click();
  await page.getByLabel('Price Black S').fill('1000');
  await page.getByLabel('Stock Black S').fill('2');
  await page.getByRole('button', { name: 'Save product' }).click();
  await expect(page).toHaveURL(/\/products$/);

  await page.getByRole('textbox', { name: /^Search by name/ }).fill(code);
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
  return { code, name };
}

/**
 * Every visible control in the page's main area (or in `root`, e.g. a dialog) that is smaller than the 48 × 48 px touch target
 * (plan §12.8), as "name width×height". Empty when all are big enough.
 */
export async function controlsBelowTouchSize(page: Page, root = 'main'): Promise<string[]> {
  // Chips are a hidden checkbox followed by the label people actually press.
  const controls = page.locator(
    `${root} :is(button, textarea, input:not([type=checkbox]):not([type=file]), input[type=checkbox] + label)`,
  );
  const tooSmall: string[] = [];
  for (const control of await controls.all()) {
    if (!(await control.isVisible())) continue;
    const box = await control.boundingBox();
    if (box && (box.height < 48 || box.width < 48)) {
      const name =
        (await control.getAttribute('aria-label')) ??
        (await control.getAttribute('placeholder')) ??
        (await control.innerText());
      tooSmall.push(
        `${name.trim()} ${String(Math.round(box.width))}×${String(Math.round(box.height))}`,
      );
    }
  }
  return tooSmall;
}

// Asked of the device, not its project name, so the light and dark twins of a device agree.
/** A touch device (phone or tablet, light or dark): touch mode is on, controls are 48 px. */
export const isTouch = () => Boolean(test.info().project.use.hasTouch);
/** A phone-sized screen (light or dark). */
export const isPhone = () => (test.info().project.use.viewport?.width ?? Infinity) < 600;

/** On Sell: one piece of a `createAndOpen` product, paid in cash. */
export async function sellOne(page: Page, code: string) {
  await page.getByRole('searchbox', { name: 'Find an item' }).fill(code);
  await page.getByRole('button', { name: new RegExp(`Kurtha ${code}`) }).click();
  // The cart bar ("1 item · NPR 1,000 · Pay"), not the closing checkout's "1 item" row.
  if (isPhone()) await page.getByRole('button', { name: /· Pay$/ }).click();
  await page.getByRole('button', { name: /^Pay NPR/ }).click();
  const checkout = page.getByRole('dialog', { name: 'Checkout' });
  await checkout.getByRole('button', { name: 'NPR 1,000', exact: true }).click();
  await checkout.getByRole('button', { name: /^Complete sale/ }).click();
  await expect(checkout.getByRole('heading', { name: 'Bill saved' })).toBeVisible();
  await checkout.getByRole('button', { name: 'New sale' }).click();
}
