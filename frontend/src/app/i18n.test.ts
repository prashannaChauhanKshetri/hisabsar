import { act, waitFor } from '@testing-library/react';

import { usePreferences } from '@/lib/preferences';

import { i18n } from './i18n';

describe('i18n', () => {
  afterEach(async () => {
    act(() => {
      usePreferences.getState().setLanguage('en');
      usePreferences.getState().setNepaliDigits(false);
    });
    await waitFor(() => {
      expect(i18n.language).toBe('en');
    });
  });

  it('starts in English', () => {
    expect(i18n.t('app.name')).toBe('Hisabsar');
    expect(document.documentElement.lang).toBe('en');
  });

  it('follows the device language preference, including <html lang>', async () => {
    expect(i18n.hasResourceBundle('ne', 'translation')).toBe(false); // only the language in use
    act(() => {
      usePreferences.getState().setLanguage('ne');
    });
    await waitFor(() => {
      expect(i18n.t('app.name')).toBe('हिसाबसार');
    });
    expect(document.documentElement.lang).toBe('ne');
  });

  it('puts numbers in a sentence in Nepali digits when the device shows them', () => {
    expect(i18n.t('home.compare_week', { count: 7 })).toBe('vs the 7 days before');
    act(() => {
      usePreferences.getState().setNepaliDigits(true);
    });
    expect(i18n.t('home.compare_week', { count: 7 })).toBe('vs the ७ days before');
    // Printed pages keep English digits.
    expect(i18n.t('home.compare_week', { count: 7, latinDigits: true })).toBe(
      'vs the 7 days before',
    );
  });
});
