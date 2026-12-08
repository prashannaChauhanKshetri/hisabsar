import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';

import type { PatchedShopUpdateRequest, Shop } from '@/api/model';
import '@/app/i18n';
import { Providers } from '@/app/providers';
import { API_BASE } from '@/lib/api-client';
import { server } from '@/mocks/node';

import { ShopDetailsForm } from './ShopDetailsForm';

const SHOP: Shop = {
  name: 'Femina',
  legalName: '',
  panVatNo: '',
  phone: '',
  address: 'Nepalgunj',
  vatMode: 'none',
  vatRateBp: 1300,
  billPrefix: 'FEM',
  billPrefixLocked: false,
  billFooter: '',
  purchaseVatInCost: false,
  creditOverdueDays: 30,
  logoUrl: null,
};

/** Answers PATCH /shop like the server, and keeps what the form sent. */
function acceptUpdates() {
  const sent: PatchedShopUpdateRequest[] = [];
  server.use(
    http.patch(`${API_BASE}/shop`, async ({ request }) => {
      const body = (await request.json()) as PatchedShopUpdateRequest;
      sent.push(body);
      return HttpResponse.json<Shop>({ ...SHOP, ...body });
    }),
  );
  return sent;
}

function renderForm(shop: Shop = SHOP) {
  render(
    <Providers env="test">
      <ShopDetailsForm shop={shop} registerCode="R1" />
    </Providers>,
  );
}

const save = () => userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

describe('ShopDetailsForm', () => {
  it('sends only what changed, with the prefix upper-cased and VAT as basis points', async () => {
    const sent = acceptUpdates();
    renderForm({ ...SHOP, panVatNo: '609876543' });
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();

    await userEvent.clear(screen.getByLabelText('Bill number prefix'));
    await userEvent.type(screen.getByLabelText('Bill number prefix'), 'fm');
    await userEvent.click(screen.getByText('Added on top'));
    await userEvent.clear(screen.getByLabelText('VAT rate'));
    await userEvent.type(screen.getByLabelText('VAT rate'), '13.5');
    await save();

    await waitFor(() => {
      expect(sent).toEqual([{ billPrefix: 'FM', vatMode: 'added', vatRateBp: 1350 }]);
    });
    expect(await screen.findByText('Shop settings saved')).toBeInTheDocument();
  });

  it('asks for the PAN before VAT can be turned on, and sends nothing until then', async () => {
    const sent = acceptUpdates();
    renderForm();
    await userEvent.click(screen.getByText('Included in prices'));
    await save();
    expect(await screen.findByText('Add your PAN/VAT number before turning VAT on.')).toBeVisible();
    expect(sent).toEqual([]);
  });

  it('shows the bill number the prefix will make, kept on one line', () => {
    renderForm();
    const example = screen.getByText(/^FEM-R1-\d{4}-000001$/);
    expect(example.parentElement).toHaveTextContent(
      /^Bills will be numbered FEM-R1-\d{4}-000001\./,
    );
    expect(example).toHaveClass('hs-num');
  });

  it('keeps a prefix that bills already carry read-only, and says why', () => {
    renderForm({ ...SHOP, billPrefixLocked: true });
    expect(screen.getByLabelText('Bill number prefix')).toHaveAttribute('readonly');
    expect(screen.getByText('Fixed: bills have already been made with it.')).toBeInTheDocument();
  });

  it('refuses a PAN that is not 9 digits', async () => {
    const sent = acceptUpdates();
    renderForm();
    await userEvent.type(screen.getByLabelText(/^PAN\/VAT number/), '12345');
    await save();
    expect(await screen.findByText('A PAN/VAT number has 9 digits')).toBeVisible();
    expect(sent).toEqual([]);
  });
  it('sends when credit is overdue, as whole days from 1 to 365', async () => {
    const sent = acceptUpdates();
    renderForm();
    const days = screen.getByLabelText('Credit is overdue after');
    await userEvent.clear(days);
    await save();
    expect(await screen.findByText('Enter a number of days from 1 to 365.')).toBeInTheDocument();
    expect(sent).toEqual([]);

    await userEvent.clear(days);
    await userEvent.type(days, '45');
    await save();
    await waitFor(() => {
      expect(sent).toEqual([{ creditOverdueDays: 45 }]);
    });
  });
});
