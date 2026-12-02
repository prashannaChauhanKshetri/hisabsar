import { act } from '@testing-library/react';

import { usePreferences } from '@/lib/preferences';

import { i18n } from './i18n';

describe('i18n', () => {
  afterEach(() => {
    act(() => {
      usePreferences.getState().setLanguage('en');
    });
  });

  it('starts in English', () => {
    expect(i18n.t('app.name')).toBe('Hisabsar');
    expect(document.documentElement.lang).toBe('en');
  });

  it('follows the device language preference, including <html lang>', () => {
    act(() => {
      usePreferences.getState().setLanguage('ne');
    });
    expect(i18n.t('app.name')).toBe('हिसाबसार');
    expect(document.documentElement.lang).toBe('ne');
  });
});
