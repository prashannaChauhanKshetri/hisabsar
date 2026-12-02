import { useMantineColorScheme, type MantineColorScheme } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import type { CalendarDisplay, Language } from '@/lib/calendar';
import { usePreferences, type TouchModeSetting } from '@/lib/preferences';

export interface ChoiceSetting {
  id: 'language' | 'theme' | 'calendar' | 'touch';
  label: string;
  description: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}

export interface ToggleSetting {
  id: 'nepaliDigits';
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/**
 * The per-device display settings, defined once. The top-bar Display menu and the Settings screen
 * both render from this, so they can never offer different options.
 */
export function useDisplaySettings(): { choices: ChoiceSetting[]; digits: ToggleSetting } {
  const { t } = useTranslation();
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const prefs = usePreferences();

  const choices: ChoiceSetting[] = [
    {
      id: 'language',
      label: t('settings.language'),
      description: t('settings.languageHelp'),
      value: prefs.language,
      // Each language is named in itself, so anyone can find their own.
      options: [
        { value: 'en', label: 'English' },
        { value: 'ne', label: 'नेपाली' },
      ],
      onChange: (v) => {
        prefs.setLanguage(v as Language);
      },
    },
    {
      id: 'theme',
      label: t('display.theme'),
      description: t('settings.themeHelp'),
      value: colorScheme,
      options: [
        { value: 'light', label: t('display.light') },
        { value: 'dark', label: t('display.dark') },
        { value: 'auto', label: t('display.system') },
      ],
      onChange: (v) => {
        setColorScheme(v as MantineColorScheme);
      },
    },
    {
      id: 'calendar',
      label: t('display.calendar'),
      description: t('settings.calendarHelp'),
      value: prefs.calendarDisplay,
      options: [
        { value: 'bs', label: t('display.bs') },
        { value: 'ad', label: t('display.ad') },
        { value: 'both', label: t('display.both') },
      ],
      onChange: (v) => {
        prefs.setCalendarDisplay(v as CalendarDisplay);
      },
    },
    {
      id: 'touch',
      label: t('display.touch'),
      description: t('settings.touchHelp'),
      value: prefs.touchMode,
      options: [
        { value: 'auto', label: t('display.auto') },
        { value: 'on', label: t('display.on') },
        { value: 'off', label: t('display.off') },
      ],
      onChange: (v) => {
        prefs.setTouchMode(v as TouchModeSetting);
      },
    },
  ];

  const digits: ToggleSetting = {
    id: 'nepaliDigits',
    label: t('settings.digits'),
    description: t('settings.digitsHelp'),
    checked: prefs.nepaliDigits,
    onChange: prefs.setNepaliDigits,
  };

  return { choices, digits };
}
