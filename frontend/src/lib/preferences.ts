// Per-device display preferences, saved in localStorage. They change how things look on this device
// only; nothing here is sent to the server or affects stored data.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { CalendarDisplay, Language } from './calendar';

/** `auto` = on for touch screens (pointer: coarse), off for mouse; `on`/`off` force it (plan §12.8). */
export type TouchModeSetting = 'auto' | 'on' | 'off';

interface DevicePreferences {
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  touchMode: TouchModeSetting;
  setTouchMode: (touchMode: TouchModeSetting) => void;
  /** UI language. English by default until the owner chooses otherwise. */
  language: Language;
  /** BS, AD or both (ADR 0008). BS is the plan's default. */
  calendarDisplay: CalendarDisplay;
  /** Devanagari digits for money and dates, independent of UI language. */
  nepaliDigits: boolean;
  setLanguage: (language: Language) => void;
  setCalendarDisplay: (display: CalendarDisplay) => void;
  setNepaliDigits: (on: boolean) => void;
}

export const usePreferences = create<DevicePreferences>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      setSidebarCollapsed: (sidebarCollapsed) => {
        set({ sidebarCollapsed });
      },
      touchMode: 'auto',
      setTouchMode: (touchMode) => {
        set({ touchMode });
      },
      language: 'en',
      setLanguage: (language) => {
        set({ language });
      },
      calendarDisplay: 'bs',
      nepaliDigits: false,
      setCalendarDisplay: (calendarDisplay) => {
        set({ calendarDisplay });
      },
      setNepaliDigits: (nepaliDigits) => {
        set({ nepaliDigits });
      },
    }),
    // Bump `version` and add `migrate` if the stored shape ever changes.
    { name: 'hs-preferences', version: 1 },
  ),
);
