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

/** A one-size, one-colour product (Black S, NPR 1,000, 2 in stock), opened from the list. */
export async function createAndOpen(page: Page) {
  const code = `E2E-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
  const name = `Leggings ${code}`;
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
