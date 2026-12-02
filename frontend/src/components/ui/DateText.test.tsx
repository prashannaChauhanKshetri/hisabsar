import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { Providers } from '@/app/providers';
import { usePreferences } from '@/lib/preferences';

import { DateText } from './DateText';

// 10:42 on 1 Dec 2026 in Nepal = 2083 Mangsir 15.
const BILLED_AT = '2026-12-01T04:57:00.000Z';

function renderDate() {
  render(
    <Providers env="test">
      <DateText value={BILLED_AT} />
    </Providers>,
  );
}

describe('DateText', () => {
  afterEach(() => {
    act(() => {
      usePreferences.setState({ calendarDisplay: 'bs', language: 'en', nepaliDigits: false });
    });
  });

  it('shows BS by default, with AD in a tooltip', async () => {
    renderDate();
    const time = screen.getByText('2083 Mangsir 15');
    expect(time).toHaveAttribute('datetime', BILLED_AT);
    await userEvent.hover(time);
    expect(await screen.findByText('1 Dec 2026')).toBeInTheDocument();
  });

  it('follows the device setting: AD only, or both', () => {
    renderDate();
    act(() => {
      usePreferences.getState().setCalendarDisplay('ad');
    });
    expect(screen.getByText('1 Dec 2026')).toBeInTheDocument();
    act(() => {
      usePreferences.getState().setCalendarDisplay('both');
    });
    expect(screen.getByText('2083 Mangsir 15 (1 Dec 2026)')).toBeInTheDocument();
  });

  it('uses Nepali month names and digits when chosen', () => {
    renderDate();
    act(() => {
      usePreferences.setState({ language: 'ne', nepaliDigits: true });
    });
    expect(screen.getByText('२०८३ मंसिर १५')).toBeInTheDocument();
  });
});
