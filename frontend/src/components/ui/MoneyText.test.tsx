import { act, render, screen } from '@testing-library/react';

import { Providers } from '@/app/providers';
import { usePreferences } from '@/lib/preferences';

import { MoneyText } from './MoneyText';

describe('MoneyText', () => {
  afterEach(() => {
    act(() => {
      usePreferences.setState({ nepaliDigits: false });
    });
  });

  it('shows whole rupees with lakh grouping in tabular figures', () => {
    render(
      <Providers env="test">
        <MoneyText value={125000} />
      </Providers>,
    );
    const el = screen.getByText('NPR 1,25,000');
    expect(el).toHaveClass('hs-num');
  });

  it('switches to Nepali digits when the device preference is on', () => {
    render(
      <Providers env="test">
        <MoneyText value={3300} />
      </Providers>,
    );
    act(() => {
      usePreferences.getState().setNepaliDigits(true);
    });
    expect(screen.getByText('NPR ३,३००')).toBeInTheDocument();
  });
});
