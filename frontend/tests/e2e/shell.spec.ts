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

/** Demo owner from src/mocks/fixtures.ts (mock API, dev only). */
const OWNER = { email: 'owner@femina.test', password: 'femina-demo-2083', otp: '123456' };

async function logIn(page: Page, path = '/') {
  await page.goto(path);
  await page.getByLabel(/^Email/).fill(OWNER.email);
  await page.getByLabel(/^Password/).fill(OWNER.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('heading', { name: 'Enter your 2FA code' }).waitFor();
  await page.keyboard.type(OWNER.otp);
  await page.getByRole('button', { name: 'Verify' }).click();
  await page.waitForURL((url) => url.pathname !== '/login');
}

test.describe('login', () => {
  test('password, then 2FA code, then back to the page asked for', async ({ page }) => {
    await page.goto('/stock');
    await expect(page).toHaveURL(/\/login\?redirect=%2Fstock$/);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await screenshot(page, 'login');
    await expectNoSeriousA11yIssues(page);

    await page.getByLabel(/^Email/).fill(OWNER.email);
    await page.getByLabel(/^Password/).fill(OWNER.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('heading', { name: 'Enter your 2FA code' })).toBeVisible();
    await page.keyboard.type('111111');
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page.getByRole('alert')).toContainText('That code is not right');
    await screenshot(page, 'login-2fa-error');
    await expectNoSeriousA11yIssues(page);

    await page.keyboard.type(OWNER.otp);
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page).toHaveURL(/\/stock$/);
    await expect(page.getByText('Femina', { exact: true })).toBeVisible();
  });

  test('dev-only demo buttons fill the login without typing', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Fill in the demo owner (dev only)' }).click();
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByRole('button', { name: 'Fill in the demo code (dev only)' }).click();
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page.getByText('Femina', { exact: true })).toBeVisible();
  });

  test('wrong password shows a clear error', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel(/^Email/).fill(OWNER.email);
    await page.getByLabel(/^Password/).fill('not-the-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toContainText('Email or password is wrong.');
    await screenshot(page, 'login-error');
  });
});

test.describe('app shell', () => {
  test.beforeEach(async ({ page }) => {
    await logIn(page);
  });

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

  test('Settings: display and account sections', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Display' })).toBeVisible();
    // Tapping the row's label toggles the switch (a bigger target than the switch itself).
    await page.getByText('Nepali digits', { exact: true }).click();
    await expect(page.getByRole('switch', { name: 'Nepali digits' })).toBeChecked();
    await screenshot(page, 'settings-display');
    await expectNoSeriousA11yIssues(page);

    await page.getByRole('link', { name: 'Account' }).click();
    await expect(page).toHaveURL(/section=account/);
    await screenshot(page, 'settings-account');
    await expectNoSeriousA11yIssues(page);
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
    // Wait for the app to render: the shortcut listener exists only after React mounts.
    await expect(page.getByRole('heading', { name: 'Home is not built yet' })).toBeVisible();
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
  test.beforeEach(async ({ page }) => {
    await logIn(page);
  });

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
  test.beforeEach(async ({ page }) => {
    await logIn(page);
  });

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
