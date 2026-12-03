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
}

export const useDevice = create<DeviceState>()(
  persist(
    (set) => ({
      register: null,
      setRegister: (register) => {
        set({ register });
      },
    }),
    { name: 'hs-device', version: 1 },
  ),
);
