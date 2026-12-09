// Phase 3C: every screen in Nepali with Nepali digits, on the phone and the laptop, read as the
// user sees it. It fails on:
// - English digits in the app's own text: counts in a sentence, money, times, plain numbers;
// - an English string from en.ts shown in place of its Nepali, or a translation key (bill.item);
// - an English sentence in a field's hint or a button's spoken name (aria-label, placeholder).
// What the shop typed (product, customer and supplier names, colours, notes) and codes (bill numbers,
// design codes, barcodes, phone and PAN numbers, marked translate="no") are data and stay as typed.
// Printed bills, labels and day papers are English on purpose: marked lang="en" and left out.

import { expect, test, type Page } from '@playwright/test';

import { en } from '../../src/locales/en';
import { ne } from '../../src/locales/ne';
import { chooseCounter, logIn, screenshot } from './helpers';

interface Tree {
  [key: string]: string | Tree;
}

function leaves(tree: Tree, path = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[`${path}${key}`, value] as [string, string]]
      : leaves(value, `${path}${key}.`),
  );
}

const NE = new Map(leaves(ne as Tree));
/** English strings (with no {{placeholders}}) whose Nepali is different: never shown in Nepali. */
const ENGLISH = leaves(en)
  .filter(([key, text]) => !text.includes('{{') && NE.get(key) !== text)
  .map(([, text]) => text);
const KEYS = leaves(en).map(([key]) => key);
/** Nepali strings that show English digits on purpose: they explain digits or the print window. */
const DIGITS_KEPT = [NE.get('settings.digitsHelp'), NE.get('labels.printerHelp')].filter(
  (text): text is string => text !== undefined,
);

const SCREENS: [name: string, path: string][] = [
  ['home', '/'],
  ['sell', '/sell'],
  ['bills', '/bills'],
  ['cash', '/cash'],
  ['cash-book', '/cash?tab=book'],
  ['cash-expenses', '/cash?tab=expenses'],
  ['catalog', '/catalog'],
  ['products', '/products'],
  ['product-new', '/products/new'],
  ['product-import', '/products/import'],
  ['stock', '/stock'],
  ['stock-count', '/stock/count'],
  ['purchases', '/purchases'],
  ['purchase-new', '/purchases/new'],
  ['suppliers', '/suppliers'],
  ['customers', '/customers'],
  ['labels', '/labels'],
  ['reports', '/reports'],
  ['report-items', '/reports?report=items'],
  ['report-payments', '/reports?report=payments'],
  ['report-slow-movers', '/reports?report=slow-movers'],
  ['report-stock-value', '/reports?report=stock-value'],
  ['report-purchases', '/reports?report=purchases'],
  ['settings-display', '/settings?section=display'],
  ['settings-shop', '/settings?section=shop'],
  ['settings-device', '/settings?section=device'],
  ['settings-hardware', '/settings?section=hardware'],
  ['settings-account', '/settings?section=account'],
];

/** The first record's page, opened from its list: data the shop typed fills these. */
const DETAILS: [name: string, list: string, link: string][] = [
  ['product', '/products', 'a[href^="/products/0"]'],
  ['customer', '/customers', 'a[href^="/customers/0"]'],
  ['supplier', '/suppliers', 'a[href^="/suppliers/0"]'],
];

const NEPALI = JSON.stringify({
  state: { language: 'ne', calendarDisplay: 'bs', nepaliDigits: true },
  version: 1,
});

test.beforeEach(() => {
  const project = test.info().project.name;
  test.skip(project !== 'phone' && project !== 'laptop-1366', 'Nepali is read on two sizes');
});

/** Logs in and picks counter R1 (in English, as the helpers do), then turns on Nepali digits. */
async function inNepali(page: Page) {
  await logIn(page);
  await chooseCounter(page); // Sell and Cash show their screens only on a counter
  await page.evaluate((value) => {
    const stored = JSON.parse(localStorage.getItem('hs-preferences') ?? '{}') as {
      state?: object;
    };
    const wanted = JSON.parse(value) as { state: object };
    localStorage.setItem(
      'hs-preferences',
      JSON.stringify({ ...wanted, state: { ...stored.state, ...wanted.state } }),
    );
  }, NEPALI);
}

interface Found {
  digits: string[];
  words: string[];
}

/** What the screen shows that is not Nepali, read from the page as rendered. */
function readScreen(page: Page): Promise<Found> {
  return page.evaluate(
    ({ english, keys, digitsKept }) => {
      // Codes, recognised by their shape: FEM-R1-8384-000123, E2E-AB12, F2, R1, UTF-8, an email.
      const CODE = /\b[A-Z0-9]+(?:-[A-Z0-9]+)+\b|\S+@\S+|\b[A-Z]+\d+\b/g;
      const DEVANAGARI = /[\u0900-\u097F]/;
      const englishSet = new Set(english);
      const keySet = new Set(keys);
      const shown = (el: Element) => {
        const box = el.getBoundingClientRect();
        return (
          box.width > 0 &&
          box.height > 0 &&
          getComputedStyle(el).visibility !== 'hidden' &&
          !el.closest('script,style,[aria-hidden=true],[lang=en],[translate=no]')
        );
      };
      const texts: { text: string; spoken: boolean }[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent?.trim() ?? '';
        if (text && node.parentElement && shown(node.parentElement))
          texts.push({ text, spoken: false });
      }
      // A chosen option shows as a read-only input's value: "सबै (१२२२)".
      for (const el of document.querySelectorAll<HTMLInputElement>('input[readonly]')) {
        if (el.value && shown(el)) texts.push({ text: el.value, spoken: false });
      }
      for (const el of document.querySelectorAll('[placeholder],[aria-label],[title]')) {
        if (!shown(el)) continue;
        for (const attr of ['placeholder', 'aria-label', 'title']) {
          const text = el.getAttribute(attr)?.trim();
          if (text) texts.push({ text, spoken: true });
        }
      }

      const digits = new Set<string>();
      const words = new Set<string>();
      for (const { text, spoken } of texts) {
        if (englishSet.has(text) || keySet.has(text)) words.add(text);
        // A whole English sentence as a hint or a spoken name: "Toggle password visibility".
        if (spoken && !DEVANAGARI.test(text) && /^[A-Z][a-z]+( [a-z]+)+$/.test(text))
          words.add(text);
        if (digitsKept.includes(text)) continue;
        // A line joins parts with " · "; a part the shop typed ("Sita Sharma 2") is data.
        for (const part of text.split(' · ')) {
          const plain = part.replace(CODE, '');
          if (!/[0-9]/.test(plain)) continue;
          const latin = (plain.match(/[A-Za-z]+/g) ?? []).filter((w) => w !== 'NPR');
          const app =
            DEVANAGARI.test(plain) || // a count in a Nepali sentence: "7 दिन"
            /^[+\-−]?[\d,.]+%?$/.test(plain) || // a plain number: "12"
            /\b\d{1,2}:\d{2}\b/.test(plain) || // a time: "14:05"
            (/NPR\s?[\d,]+/.test(plain) && latin.length === 0); // money, not in a typed note
          if (app) digits.add(text);
        }
      }
      return { digits: [...digits], words: [...words] };
    },
    { english: ENGLISH, keys: KEYS, digitsKept: DIGITS_KEPT },
  );
}

async function settled(page: Page) {
  await page.waitForLoadState('networkidle');
  await expect(page.locator('.mantine-Loader-root, [data-loading=true]')).toHaveCount(0);
}

test('the login screen is in Nepali', async ({ page }) => {
  await page.addInitScript((value) => {
    localStorage.setItem('hs-preferences', value);
  }, NEPALI);
  await page.goto('/login');
  await settled(page);
  await screenshot(page, 'nepali-login');
  expect(await readScreen(page)).toEqual({ digits: [], words: [] });
});

for (const [name, path] of SCREENS) {
  test(`${name} is in Nepali with Nepali digits`, async ({ page }) => {
    await inNepali(page);
    await page.goto(path);
    await settled(page);
    await screenshot(page, `nepali-${name}`);
    expect(await readScreen(page)).toEqual({ digits: [], words: [] });
  });
}

for (const [name, list, link] of DETAILS) {
  test(`a ${name}'s page is in Nepali with Nepali digits`, async ({ page }) => {
    await inNepali(page);
    await page.goto(list);
    await page.locator(link).first().click();
    await settled(page);
    await screenshot(page, `nepali-${name}`);
    expect(await readScreen(page)).toEqual({ digits: [], words: [] });
  });
}
