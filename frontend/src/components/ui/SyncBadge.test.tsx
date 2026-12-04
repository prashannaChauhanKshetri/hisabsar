import { act, render, screen } from '@testing-library/react';

import '@/app/i18n';
import { Providers } from '@/app/providers';
import { syncStatusOf, useSyncState } from '@/lib/sync-status';

import { SyncBadge } from './SyncBadge';

function setBrowserOnline(online: boolean) {
  Object.defineProperty(navigator, 'onLine', { value: online, configurable: true });
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

describe('syncStatusOf', () => {
  it.each([
    [true, 0, false, 0, 'online'],
    [true, 3, false, 0, 'syncing'],
    [true, 3, true, 0, 'failed'],
    [true, 3, true, 1, 'attention'],
    [false, 3, true, 1, 'offline'], // offline explains everything else, so it wins
  ] as const)(
    'online=%s pending=%i failed=%s attention=%i → %s',
    (online, pending, failed, attention, expected) => {
      expect(syncStatusOf(online, { pending, failed, attention })).toBe(expected);
    },
  );
});

describe('SyncBadge', () => {
  afterEach(() => {
    act(() => {
      setBrowserOnline(true);
      useSyncState.setState({ pending: 0, failed: false });
    });
  });

  function renderBadge() {
    render(
      <Providers env="test">
        <SyncBadge onClick={() => undefined} />
      </Providers>,
    );
    return screen.getByRole('status');
  }

  it('shows Online, then calmly reports going offline', () => {
    const badge = renderBadge();
    expect(badge).toHaveTextContent('Online');
    act(() => {
      setBrowserOnline(false);
    });
    expect(badge).toHaveTextContent('Offline — billing still works');
  });

  it('counts bills waiting to sync, with correct plurals', () => {
    const badge = renderBadge();
    act(() => {
      useSyncState.setState({ pending: 1 });
    });
    expect(badge).toHaveTextContent('1 bill syncing');
    act(() => {
      useSyncState.setState({ pending: 3 });
    });
    expect(badge).toHaveTextContent('3 bills syncing');
  });
});
