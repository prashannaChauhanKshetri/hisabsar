import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** Saved for human review (plan: "UI changes have Playwright screenshots"), not pixel-compared yet. */
async function screenshot(page: Page, name: string) {
  await page.screenshot({
    path: `tests/e2e/screenshots/${test.info().project.name}/${name}.png`,
    animations: 'disabled',
  });
}

/** WCAG 2.1 AA scan; serious and critical violations fail the test. */
async function expectNoSeriousA11yIssues(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);
}

test.describe('app shell', () => {
  test('home and a module page', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Home is not built yet' })).toBeVisible();
    await screenshot(page, 'home');
    await expectNoSeriousA11yIssues(page);

    await page.goto('/bills');
    await expect(page.getByRole('heading', { name: 'Bills is not built yet' })).toBeVisible();
    await screenshot(page, 'bills');
  });

  test('display menu', async ({ page }) => {
    await page.goto('/bills');
    await page.getByRole('button', { name: 'Display settings' }).click();
    await expect(page.getByText('Calendar', { exact: true })).toBeVisible();
    await screenshot(page, 'display-menu');
    await expectNoSeriousA11yIssues(page);
  });

  test('Nepali UI with BS and AD dates', async ({ page }) => {
    await page.goto('/bills');
    await page.getByRole('button', { name: 'नेपालीमा हेर्नुहोस्' }).click();
    await page.getByRole('button', { name: 'देखावट सेटिङ' }).click();
    await page.getByText('दुवै', { exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ne');
    await screenshot(page, 'nepali');
  });

  test('Sell runs full-screen', async ({ page }) => {
    await page.goto('/sell');
    await expect(page.getByRole('link', { name: 'Back to Home' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0);
    await screenshot(page, 'sell');
  });

  test('Ctrl+K opens page search', async ({ page }, info) => {
    test.skip(info.project.name === 'phone', 'No keyboard shortcuts on phones');
    await page.goto('/');
    await page.keyboard.press('ControlOrMeta+k');
    const search = page.getByRole('textbox', { name: 'Search' });
    await expect(search).toBeFocused();
    await search.fill('stock');
    await screenshot(page, 'search');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/stock$/);
  });
});

test.describe('sync badge', () => {
  test('reports going offline and back online', async ({ page, context }) => {
    await page.goto('/bills');
    const badge = page.getByRole('status');
    await expect(badge).toContainText('Online');
    await context.setOffline(true);
    await expect(badge).toContainText('Offline — billing still works');
    await screenshot(page, 'offline');
    await context.setOffline(false);
    await expect(badge).toContainText('Online');
  });
});

test.describe('touch mode', () => {
  test('every visible control is at least 48 × 48 px', async ({ page }, info) => {
    test.skip(!['tablet-touch', 'phone'].includes(info.project.name), 'Touch devices only');
    await page.goto('/bills');
    const controls = page.locator(
      'header :is(button, a), nav :is(button, a), footer :is(button, a)',
    );
    const tooSmall: string[] = [];
    for (const control of await controls.all()) {
      if (!(await control.isVisible())) continue;
      const box = await control.boundingBox();
      if (box && (box.height < 48 || box.width < 48)) {
        const name = (await control.getAttribute('aria-label')) ?? (await control.innerText());
        tooSmall.push(`${name.trim()} ${Math.round(box.width)}×${Math.round(box.height)}`);
      }
    }
    expect(tooSmall).toEqual([]);
  });
});
