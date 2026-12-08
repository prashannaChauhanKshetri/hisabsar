// Touch mode (plan §12.8): bigger controls for tablets and touch laptops at the counter.

import { createTheme, rem } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';

import { usePreferences } from '@/lib/preferences';

/** Minimum touch target, from the plan (WCAG 2.5.5 asks for 44 px; we use 48). */
export const TOUCH_TARGET = 48;

/** True when touch mode is on: forced by the device setting, or `auto` on a touch screen. */
export function useTouchMode(): boolean {
  const setting = usePreferences((s) => s.touchMode);
  // getInitialValueInEffect: false → read the media query on first render, so there is no flash of
  // small controls on a tablet.
  const coarsePointer = useMediaQuery('(pointer: coarse)', false, {
    getInitialValueInEffect: false,
  });
  return setting === 'on' || (setting === 'auto' && coarsePointer);
}

/**
 * Applied on top of the base theme in touch mode. Mantine's `lg` Button, inputs and PinInput are
 * 50 px (≥ 48), and icon buttons match them. Covers the controls used so far; when a new control type appears, add it here and to the Playwright target check.
 */
export const touchThemeOverride = createTheme({
  components: {
    Button: { defaultProps: { size: 'lg' } },
    TextInput: { defaultProps: { size: 'lg' } },
    PasswordInput: { defaultProps: { size: 'lg' } },
    PinInput: { defaultProps: { size: 'lg' } },
    NumberInput: { defaultProps: { size: 'lg' } },
    Select: { defaultProps: { size: 'lg' } },
    Autocomplete: { defaultProps: { size: 'lg' } },
    Textarea: { defaultProps: { size: 'lg' } },
    SegmentedControl: { defaultProps: { size: 'lg' } },
    ActionIcon: { defaultProps: { size: 'input-lg' } },
    // The X of every dialog and drawer.
    ModalCloseButton: { defaultProps: { size: TOUCH_TARGET, iconSize: 20 } },
    DrawerCloseButton: { defaultProps: { size: TOUCH_TARGET, iconSize: 20 } },
    // Mantine's largest Chip is 40 px tall.
    Chip: { defaultProps: { size: 'lg' }, styles: { label: { height: rem(TOUCH_TARGET) } } },
    NavLink: { styles: { root: { minHeight: rem(TOUCH_TARGET) } } },
    // Menu items are styled through the parent Menu's `item` selector.
    Menu: { styles: { item: { minHeight: rem(TOUCH_TARGET) } } },
    Tabs: { styles: { tab: { minHeight: rem(TOUCH_TARGET) } } },
  },
});
