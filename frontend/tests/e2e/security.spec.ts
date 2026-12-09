// Phase 3A: the security review (docs/plans/phase-3-hardening.md, docs/security/asvs-l2.md).

import { expect, test, type Page } from '@playwright/test';

import { securityHeaders } from '../../security-headers';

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

test.describe('the built app under the production headers', () => {
  // The preview server sends infra/caddy/security-headers.caddy, as Caddy will in production.
  test.use({ baseURL: 'http://femina.localhost:4173' });
  test.beforeEach(() => {
    const { name } = test.info().project;
    test.skip(
      !['desktop-light', 'phone'].includes(name),
      'the headers do not depend on the screen',
    );
  });

  /** Every Content-Security-Policy refusal on the page, as the browser reports it. */
  async function watchRefusals(page: Page): Promise<string[]> {
    const refused: string[] = [];
    await page.exposeFunction('reportRefusal', (what: string) => refused.push(what));
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (event) => {
        void (window as unknown as { reportRefusal: (w: string) => Promise<void> }).reportRefusal(
          `${event.effectiveDirective} ${event.blockedURI}`,
        );
      });
    });
    return refused;
  }

  test('the app is sent with them', async ({ page }) => {
    const expected = Object.fromEntries(
      Object.entries(securityHeaders()).map(([name, value]) => [name.toLowerCase(), value]),
    );
    expect(Object.keys(expected)).toContain('content-security-policy');
    const response = await page.goto('/login');
    expect(response?.headers()).toMatchObject(expected);
  });

  test('every screen works under the policy, and an injected script does not run', async ({
    page,
  }) => {
    test.slow();
    const refused = await watchRefusals(page);
    await logIn(page);
    const screens = ['/', '/sell', '/bills', '/products', '/stock', '/labels', '/purchases'];
    screens.push('/customers', '/suppliers', '/cash', '/reports', '/catalog', '/settings');
    for (const path of screens) {
      await page.goto(path);
      await expect(page.locator('#root')).not.toBeEmpty();
      await page.waitForLoadState('networkidle');
    }
    expect(refused).toEqual([]);

    // What an attacker would try: a script written into the page. The policy stops it...
    const ran = await page.evaluate(() => {
      const script = document.createElement('script');
      script.textContent = 'window.injected = true';
      document.head.append(script);
      return (window as unknown as { injected?: boolean }).injected === true;
    });
    expect(ran).toBe(false);
    await expect.poll(() => refused).toEqual([expect.stringMatching(/^script-src-elem inline/)]);

    // ...while the camera scanner's WebAssembly decoder (ADR 0013) is still allowed to start.
    const wasm = await page.evaluate(async () => {
      const empty = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
      await WebAssembly.compile(empty);
      return true;
    });
    expect(wasm).toBe(true);
  });
});
