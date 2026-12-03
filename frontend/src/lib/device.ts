// Which counter this device is (plan P4), saved in localStorage. Bill numbers carry the register
// code (FEM-R1-…), so two devices must never be the same register. Kept apart from display
// preferences: this one decides data, not looks.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface DeviceRegister {
  id: string;
  /** "R1": shown in the top bar and printed in bill numbers. */
  code: string;
}

interface DeviceState {
  register: DeviceRegister | null;
  setRegister: (register: DeviceRegister | null) => void;
  /** Print the bill as soon as a sale completes (plan P6). Off by default: not every counter has a printer. */
  autoPrint: boolean;
  setAutoPrint: (autoPrint: boolean) => void;
}

export const useDevice = create<DeviceState>()(
  persist(
    (set) => ({
      register: null,
      setRegister: (register) => {
        set({ register });
      },
      autoPrint: false,
      setAutoPrint: (autoPrint) => {
        set({ autoPrint });
      },
    }),
    { name: 'hs-device', version: 1 },
  ),
);
