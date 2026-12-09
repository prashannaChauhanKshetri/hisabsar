import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { forgetFilters, useRememberedState } from './remembered-filters';

describe('remembered list filters', () => {
  it('come back when the screen opens again, until logout', () => {
    const first = renderHook(() => useRememberedState('bills.period', 'all'));
    act(() => {
      first.result.current[1]('today');
    });
    first.unmount();

    const again = renderHook(() => useRememberedState('bills.period', 'all'));
    expect(again.result.current[0]).toBe('today');
    again.unmount();

    forgetFilters();
    const afterLogout = renderHook(() => useRememberedState('bills.period', 'all'));
    expect(afterLogout.result.current[0]).toBe('all');
  });
});
