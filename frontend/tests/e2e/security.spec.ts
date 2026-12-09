// Phase 3A: the security review (docs/plans/phase-3-hardening.md, docs/security/asvs-l2.md).

import { expect, test } from '@playwright/test';

import { controlsBelowTouchSize, expectNoSeriousA11yIssues, logIn, screenshot } from './helpers';

const isTouch = () => ['phone', 'tablet-touch'].includes(test.info().project.name);

test('log out all devices: it says what it does, then goes to the login screen', async ({
  page,
}) => {
  await logIn(page, '/settings?section=account');
  const main = page.getByRole('main');
  await main.getByRole('button', { name: 'Log out all devices' }).click();
  const dialog = page.getByRole('dialog', { name: 'Log out all devices?' });
  await expect(dialog.getByText(/this one too/)).toBeVisible();
  await expect(dialog.getByText(/Each device keeps its counter/)).toBeVisible();
  await screenshot(page, 'settings-log-out-everywhere');
  await expectNoSeriousA11yIssues(page);
  if (isTouch()) expect(await controlsBelowTouchSize(page, '[role="dialog"]')).toEqual([]);

  await dialog.getByRole('button', { name: 'Stay logged in' }).click();
  await expect(dialog).toBeHidden();

  // Tests share the demo owner: really logging out everywhere would log the others out too. The
  // server side is tested in backend/apps/accounts/tests/test_auth_api.py.
  await page.route('**/api/v1/auth/logout-everywhere', (route) => route.abort());
  await main.getByRole('button', { name: 'Log out all devices' }).click();
  await dialog.getByRole('button', { name: 'Log out all devices' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible(); // not heard: stay, and say so
  await expect(page).toHaveURL(/section=account/);

  await page.route('**/api/v1/auth/logout-everywhere', (route) => route.fulfill({ status: 204 }));
  await dialog.getByRole('button', { name: 'Log out all devices' }).click();
  await expect(page).toHaveURL(/\/login/);
});
