import { expect, test } from '@playwright/test';

import { expectNoSeriousA11yIssues, logIn, OWNER, screenshot } from './helpers';

test.describe('login', () => {
  test('email and password, then back to the page asked for', async ({ page }) => {
    await page.goto('/stock');
    await expect(page).toHaveURL(/\/login\?redirect=%2Fstock$/);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await screenshot(page, 'login');
    await expectNoSeriousA11yIssues(page);

    await page.getByLabel(/^Email/).fill(OWNER.email);
    await page.getByLabel(/^Password/).fill(OWNER.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/stock$/);
    await expect(page.getByText('Femina', { exact: true })).toBeVisible();
  });

  test('dev-only demo button fills the login without typing', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Fill in the demo owner (dev only)' }).click();
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Femina', { exact: true })).toBeVisible();
  });

  test('wrong password shows a clear error', async ({ page }) => {
    await page.goto('/login');
    // A made-up email per device profile: wrong passwords for the owner itself, from parallel
    // runs on one machine, would add up to the real 5-failure lockout (django-axes).
    await page.getByLabel(/^Email/).fill(`nobody-${test.info().project.name}@femina.test`);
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

  test('home and a page not built yet', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('main').getByRole('heading', { name: 'Home' })).toBeVisible();
    await screenshot(page, 'home');
    await expectNoSeriousA11yIssues(page);

    await page.goto('/catalog');
    await expect(
      page.getByRole('heading', { name: 'Online catalog is not built yet' }),
    ).toBeVisible();
    await screenshot(page, 'placeholder');
  });

  test('display menu', async ({ page }) => {
    await page.goto('/bills');
    await page.getByRole('button', { name: 'Display settings' }).click();
    await expect(page.getByText('Calendar', { exact: true })).toBeVisible();
    await screenshot(page, 'display-menu');
    await expectNoSeriousA11yIssues(page);
  });

  test('Nepali UI with BS and AD dates', async ({ page }) => {
    // Language lives only in Settings (owner, 2026-12-03); English is the default.
    await page.goto('/settings');
    await page
      .getByRole('radiogroup', { name: 'Language' })
      .getByText('नेपाली', { exact: true })
      .click();
    await page.goto('/bills');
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
    await expect(page.getByRole('main').getByRole('heading', { name: 'Home' })).toBeVisible();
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
