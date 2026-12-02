// Per-device display preferences, saved in localStorage. They change how things look on this device
// only; nothing here is sent to the server or affects stored data.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { CalendarDisplay } from './calendar';

interface DevicePreferences {
  /** BS, AD or both (ADR 0008). BS is the plan's default. */
  calendarDisplay: CalendarDisplay;
  /** Devanagari digits for money and dates, independent of UI language. */
  nepaliDigits: boolean;
  setCalendarDisplay: (display: CalendarDisplay) => void;
  setNepaliDigits: (on: boolean) => void;
}

export const usePreferences = create<DevicePreferences>()(
  persist(
    (set) => ({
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
