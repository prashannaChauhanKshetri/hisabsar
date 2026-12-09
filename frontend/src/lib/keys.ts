// Keyboard hints shown on buttons: ⌘ on a Mac, Ctrl elsewhere (the keys Mantine's `mod` means).

export const isMac =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);

/** "⌘ K" or "Ctrl K". */
export function modKey(key: string): string {
  return `${isMac ? '⌘' : 'Ctrl'} ${key}`;
}
