import { expect, test, type Page } from '@playwright/test';

import { createAndOpen, expectNoSeriousA11yIssues, isTouch, logIn, screenshot } from './helpers';

declare global {
  interface Window {
    /** Labels on the print sheet at each window.print() call (stubbed below). */
    printedLabels: number[];
  }
}

/**
 * A real print dialog would block the test, so window.print records how many labels the print
 * sheet holds at that moment, then fires `afterprint` like a browser does.
 */
async function stubPrint(page: Page) {
  await page.addInitScript(() => {
    window.printedLabels = [];
    window.print = () => {
      const sheet = document.querySelector('[data-print-root]');
      window.printedLabels.push(sheet ? sheet.querySelectorAll('svg[role=img]').length : 0);
      window.dispatchEvent(new Event('afterprint'));
    };
  });
}

const printed = (page: Page) => page.evaluate(() => window.printedLabels);

/** Search runs after a short pause: wait until only the searched product is listed. */
async function findProduct(page: Page, code: string) {
  await page.getByRole('textbox', { name: /^Search products/ }).fill(code);
  await expect(page.getByRole('list', { name: 'Choose items' }).getByRole('listitem')).toHaveCount(
    1,
  );
}

test.describe('labels', () => {
  test.beforeEach(async ({ page }) => {
    await stubPrint(page);
    await logIn(page, '/products');
  });

  test('add a variant, see it at real size, print one label per piece in stock', async ({
    page,
  }) => {
    const { code, name } = await createAndOpen(page);
    await page.goto('/labels');
    await expect(page.getByText('Nothing to print yet.', { exact: false })).toBeVisible();

    await findProduct(page, code);
    await page.getByRole('button', { name: `Add ${name} Black S` }).click();
    // Starts at the stock on hand: 2 pieces, 2 labels.
    await expect(page.getByRole('textbox', { name: `Labels for ${name} Black S` })).toHaveValue(
      '2',
    );
    await expect(page.getByRole('button', { name: `Add ${name} Black S` })).toBeDisabled();
    const print = page.getByRole('button', { name: 'Print 2 labels' });
    await expect(print).toBeEnabled();

    // The preview is the first item on the list, with its barcode.
    const queueLine = page.getByRole('list', { name: 'To print' }).getByRole('listitem');
    const barcode = /\d{8}/.exec(await queueLine.innerText())?.[0] ?? '';
    expect(barcode).not.toBe('');
    await expect(page.getByRole('img', { name: barcode })).toBeVisible();
    await screenshot(page, 'labels');
    await expectNoSeriousA11yIssues(page);

    await print.click();
    await page.getByRole('button', { name: 'Print a test label' }).click();
    expect(await printed(page)).toEqual([2, 1]);
    // The sheet is gone once printing is over.
    await expect(page.locator('[data-print-root]')).toHaveCount(0);
  });

  test('supports 70 × 30 mm preset and print orientation selection', async ({ page }) => {
    await page.goto('/labels');
    await page.getByRole('combobox', { name: 'Label size' }).click();
    await page.getByRole('option', { name: '70 × 30 mm' }).click();
    await expect(page.getByRole('combobox', { name: 'Label size' })).toHaveValue('70 × 30 mm');

    const orientation = page.getByRole('combobox', { name: 'Print orientation' });
    await expect(orientation).toHaveValue('Horizontal (match printer paper size)');
    await orientation.click();
    await page.getByRole('option', { name: 'Rotated 90° (vertical / narrow roll)' }).click();
    await expect(orientation).toHaveValue('Rotated 90° (vertical / narrow roll)');

    await page.getByRole('button', { name: 'Print a test label' }).click();
    expect(await printed(page)).toEqual([1]);
  });

  test('a scanned barcode and Enter adds that variant straight away', async ({ page }) => {
    const { name } = await createAndOpen(page);
    // The new variant's barcode, as the product page shows it (8 digits, plan 1A).
    const barcode = /\b\d{8}\b/.exec(await page.getByRole('main').innerText())?.[0] ?? '';
    expect(barcode).not.toBe('');
    await page.goto('/labels');

    const search = page.getByRole('textbox', { name: /^Search products/ });
    await search.fill(barcode);
    await search.press('Enter');
    await expect(page.getByRole('textbox', { name: `Labels for ${name} Black S` })).toBeVisible();
    await expect(search).toHaveValue('');
  });

  test('a custom label size is saved on this device and can be deleted', async ({ page }) => {
    await page.goto('/labels');
    await page.getByRole('button', { name: 'New size' }).click();
    const dialog = page.getByRole('dialog', { name: 'New size' });
    await dialog.getByRole('textbox', { name: 'Name' }).fill('Small tag');
    await dialog.getByRole('textbox', { name: 'Width (mm)' }).fill('25');
    await dialog.getByRole('textbox', { name: 'Height (mm)' }).fill('20');
    await dialog.getByRole('checkbox', { name: 'Shop name' }).uncheck();
    await screenshot(page, 'labels-new-size');
    await expectNoSeriousA11yIssues(page);
    await dialog.getByRole('button', { name: 'Save size' }).click();
    await expect(dialog).toBeHidden();

    const size = page.getByRole('combobox', { name: 'Label size' });
    await expect(size).toHaveValue('Small tag');
    // An 8-digit barcode is 99 modules: on 25 mm (22 mm inside the margins) the thinnest bar is
    // 0.22 mm, too thin for some scanners. Say so before printing.
    await expect(
      page.getByText('The thinnest barcode bars will be', { exact: false }),
    ).toBeVisible();

    await page.reload();
    await expect(size).toHaveValue('Small tag');
    await page.getByRole('button', { name: 'Delete this size' }).click();
    await expect(size).toHaveValue('38 × 25 mm');
    // Built-in sizes cannot be edited or deleted.
    await expect(page.getByRole('button', { name: 'Delete this size' })).toHaveCount(0);
  });

  test('desktop: "/" goes to search and Ctrl/Cmd+P prints the list', async ({ page }) => {
    test.skip(isTouch(), 'Keyboard devices only');
    const { code, name } = await createAndOpen(page);
    await page.goto('/labels');
    // The shortcut listener exists only after React mounts.
    await expect(page.getByRole('list', { name: 'Choose items' })).toBeVisible();
    await page.keyboard.press('/');
    await page.keyboard.type(code);
    await expect(
      page.getByRole('list', { name: 'Choose items' }).getByRole('listitem'),
    ).toHaveCount(1);
    await page.getByRole('button', { name: `Add ${name} Black S` }).click();
    await page.keyboard.press('ControlOrMeta+P');
    expect(await printed(page)).toEqual([2]);
  });

  test('touch: every control is at least 48 × 48 px', async ({ page }) => {
    test.skip(!isTouch(), 'Touch devices only');
    const { code, name } = await createAndOpen(page);
    await page.goto('/labels');
    await findProduct(page, code);
    await page.getByRole('button', { name: `Add ${name} Black S` }).click();
    await screenshot(page, 'labels-touch');

    const controls = page.locator('main :is(button, input)');
    const tooSmall: string[] = [];
    for (const control of await controls.all()) {
      if (!(await control.isVisible())) continue;
      const box = await control.boundingBox();
      if (box && (box.height < 48 || box.width < 48)) {
        const label =
          (await control.getAttribute('aria-label')) ??
          (await control.getAttribute('placeholder')) ??
          (await control.innerText());
        tooSmall.push(`${label.trim()} ${Math.round(box.width)}×${Math.round(box.height)}`);
      }
    }
    expect(tooSmall).toEqual([]);
  });
});
