// i18next setup. The language lives in the per-device preferences store (lib/preferences.ts);
// this file keeps i18next and <html lang> in step with it.
//
// Only the language in use is downloaded (Phase 3B): each one is about 20 KB gzipped, and a person
// reads one. The other is fetched when chosen in Settings. The service worker keeps both on the
// device, so switching works offline. Nepali has every English key (a type check in ne.ts), so no
// fallback language is needed.

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import type { Language } from '@/lib/calendar';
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

/** Resolves once the device's language is loaded: the app renders after it (main.tsx). */
export const i18nReady: Promise<void> = (async () => {
  const { language } = usePreferences.getState();
  await i18n.use(initReactI18next).init({
    resources: {},
    lng: language,
    fallbackLng: false,
    // React already escapes output; escaping twice would show &amp; on screen.
    interpolation: { escapeValue: false },
  });
  await applyLanguage(language);
})();

usePreferences.subscribe((state, previous) => {
  if (state.language !== previous.language) void applyLanguage(state.language);
});

export { i18n };
