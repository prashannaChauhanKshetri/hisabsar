// i18next setup. The language lives in the per-device preferences store (lib/preferences.ts);
// this file keeps i18next and <html lang> in step with it.

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import type { Language } from '@/lib/calendar';
import { usePreferences } from '@/lib/preferences';
import { en } from '@/locales/en';
import { ne } from '@/locales/ne';

// Typed keys: t('app.name') compiles, t('app.nmae') does not.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: typeof en };
  }
}

function applyLanguage(language: Language): void {
  // `lang` lets screen readers pronounce Nepali correctly and the browser pick Mukta for Devanagari.
  document.documentElement.lang = language;
  void i18n.changeLanguage(language);
}

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ne: { translation: ne } },
  lng: usePreferences.getState().language,
  fallbackLng: 'en',
  // React already escapes output; escaping twice would show &amp; on screen.
  interpolation: { escapeValue: false },
});
document.documentElement.lang = usePreferences.getState().language;

usePreferences.subscribe((state, previous) => {
  if (state.language !== previous.language) applyLanguage(state.language);
});

export { i18n };
