// i18next setup. The language lives in the per-device preferences store (lib/preferences.ts);
// this file keeps i18next and <html lang> in step with it.
//
// Only the language in use is downloaded (Phase 3B): each one is about 20 KB gzipped, and a person
// reads one. The other is fetched when chosen in Settings. The service worker keeps both on the
// device, so switching works offline. Nepali has every English key (a type check in ne.ts), so no
// fallback language is needed. Printed bills and day papers are always English, so English is also
// fetched, after the first screen, when the app is in Nepali.
//
// Numbers put into a sentence ({{count}}, {{days}}) follow the Nepali digits setting, as money and
// dates do. Printed pages pass `latinDigits: true` and keep English digits.

import i18n, { type FormatterModule } from 'i18next';
import { initReactI18next } from 'react-i18next';

import type { Language } from '@/lib/calendar';
import { toNepaliDigits } from '@/lib/digits';
import { usePreferences } from '@/lib/preferences';
import type { en } from '@/locales/en';

// Typed keys: t('app.name') compiles, t('app.nmae') does not.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: typeof en };
  }
}

const MESSAGES: Record<Language, () => Promise<object>> = {
  en: () => import('@/locales/en').then((m) => m.en),
  ne: () => import('@/locales/ne').then((m) => m.ne),
};

async function load(language: Language): Promise<void> {
  if (i18n.hasResourceBundle(language, 'translation')) return;
  i18n.addResourceBundle(language, 'translation', await MESSAGES[language]());
}

async function applyLanguage(language: Language): Promise<void> {
  await load(language);
  // `lang` lets screen readers pronounce Nepali correctly and the browser pick Mukta for Devanagari.
  document.documentElement.lang = language;
  await i18n.changeLanguage(language);
}

/**
 * A number in a sentence, in Nepali digits when the device shows them, except on printed pages.
 * Plugged in as i18next's formatter (named formats such as `{{n, number}}` are not used here).
 */
const digitsFormatter: FormatterModule = {
  type: 'formatter',
  init: () => undefined,
  add: () => undefined,
  addCached: () => undefined,
  format: (value: unknown, _format, _lng, options) => {
    const shown =
      typeof value === 'number' && !options?.latinDigits && usePreferences.getState().nepaliDigits
        ? toNepaliDigits(String(value))
        : value;
    return shown as string; // anything else passes through unchanged, as i18next's own does
  },
};

/** Resolves once the device's language is loaded: the app renders after it (main.tsx). */
export const i18nReady: Promise<void> = (async () => {
  const { language } = usePreferences.getState();
  await i18n
    .use(initReactI18next)
    .use(digitsFormatter)
    .init({
      resources: {},
      lng: language,
      fallbackLng: false,
      // React already escapes output; escaping twice would show &amp; on screen.
      interpolation: { escapeValue: false, alwaysFormat: true },
      // Redraw when a language arrives later (English for printing, below).
      react: { bindI18nStore: 'added' },
    });
  await applyLanguage(language);
  if (language !== 'en') void load('en');
})();

usePreferences.subscribe((state, previous) => {
  if (state.language !== previous.language) void applyLanguage(state.language);
  // Same language again: redraws every translated string with the new digits.
  else if (state.nepaliDigits !== previous.nepaliDigits) void i18n.changeLanguage(i18n.language);
});

export { i18n };
