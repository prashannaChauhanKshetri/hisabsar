import { act, render, screen } from '@testing-library/react';

import type { Shop } from '@/api/model';
import '@/app/i18n';
import { Providers } from '@/app/providers';
import { usePreferences } from '@/lib/preferences';

import { BillPaper, type PrintedBill } from './BillPrint';

const shop: Shop = {
  name: 'Femina',
  legalName: '',
  panVatNo: '',
  phone: '',
  address: 'Nepalgunj',
  vatMode: 'none',
  vatRateBp: 1300,
  billPrefix: 'FEM',
  billPrefixLocked: true,
  billFooter: '',
  purchaseVatInCost: false,
  creditOverdueDays: 30,
  logoUrl: null,
};

// An exchange: a 2,450 kurtha brought back, a 1,000 one taken; 1,450 given back in cash.
const bill: PrintedBill = {
  billNo: 'FEM-R1-8384-000012',
  billedAt: '2026-12-07T05:30:00Z',
  vatMode: 'none',
  vatRateBp: 0,
  lines: [
    {
      name: 'Cotton kurtha',
      nameNe: 'सुती कुर्था',
      code: 'A-12',
      size: 'L',
      colour: '',
      qty: 1,
      unitPriceNpr: 1000,
      lineDiscountNpr: 0,
    },
  ],
  subtotalNpr: 1000,
  discountNpr: 0,
  vatNpr: 0,
  totalNpr: 1000,
  payments: [{ method: 'EXCHANGE', amountNpr: 1000 }],
  changeNpr: 0,
  givenBack: [{ method: 'CASH', amountNpr: 1450 }],
};

describe('BillPaper', () => {
  afterEach(() => {
    act(() => {
      usePreferences.setState({ language: 'en', nepaliDigits: false });
    });
  });

  it('prints in English with English digits, whatever the app is shown in', () => {
    act(() => {
      usePreferences.setState({ language: 'ne', nepaliDigits: true });
    });
    render(
      <Providers env="test">
        <BillPaper bill={bill} shop={shop} />
      </Providers>,
    );
    expect(screen.getByText('Estimate')).toBeInTheDocument();
    expect(screen.getByText('Cotton kurtha (L) A-12')).toBeInTheDocument();
    expect(screen.queryByText(/सुती/)).not.toBeInTheDocument();
    expect(screen.getByText(/^2083 Mangsir 21, /)).toBeInTheDocument();
  });

  it('shows what an exchange gave back', () => {
    render(
      <Providers env="test">
        <BillPaper bill={bill} shop={shop} />
      </Providers>,
    );
    expect(screen.getByText('Exchange').nextSibling).toHaveTextContent('1,000');
    expect(screen.getByText('Given back (Cash)').nextSibling).toHaveTextContent('1,450');
  });
});
