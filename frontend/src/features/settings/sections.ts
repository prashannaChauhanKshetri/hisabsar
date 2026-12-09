/** The Settings sections, in menu order. Also the allowed values of `?section=`. */
export const SETTINGS_SECTIONS = ['display', 'shop', 'device', 'hardware', 'account'] as const;
export type SettingsSectionKey = (typeof SETTINGS_SECTIONS)[number];
