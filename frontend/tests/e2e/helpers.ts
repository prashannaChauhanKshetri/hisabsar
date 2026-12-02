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
