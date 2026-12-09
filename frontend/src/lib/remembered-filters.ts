// Lists remember their search and filters while the app is open (plan §12.5 rule 8): open a bill,
// go to Stock, come back, and Bills shows what it showed. Kept in memory only, so a reload starts
// clean, and forgotten at logout so the next person at the counter sees none of it.

import { useCallback, useState } from 'react';

const remembered = new Map<string, unknown>();

/** Like useState, but the value outlives the screen. `key` is "list.filter", e.g. "bills.period". */
export function useRememberedState<T>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() =>
    remembered.has(key) ? (remembered.get(key) as T) : initial,
  );
  const set = useCallback(
    (next: T) => {
      remembered.set(key, next);
      setValue(next);
    },
    [key],
  );
  return [value, set];
}

export function forgetFilters(): void {
  remembered.clear();
}
