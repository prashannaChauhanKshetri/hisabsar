import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';

import type { Register } from '@/api/model';
import '@/app/i18n';
import { Providers } from '@/app/providers';
import { API_BASE } from '@/lib/api-client';
import { useDevice } from '@/lib/device';
import { server } from '@/mocks/node';

import { ThisDevicePanel } from './ThisDevicePanel';

const REGISTERS: Register[] = [
  { id: 'r1', code: 'R1', name: 'Counter 1', outletName: 'Main shop' },
  { id: 'r2', code: 'R2', name: 'Counter 2', outletName: 'Main shop' },
];

function renderPanel() {
  server.use(http.get(`${API_BASE}/registers`, () => HttpResponse.json(REGISTERS)));
  render(
    <Providers env="test">
      <ThisDevicePanel />
    </Providers>,
  );
}

describe('ThisDevicePanel', () => {
  beforeEach(() => {
    useDevice.setState({ register: null });
  });

  it('remembers the chosen counter on this device', async () => {
    renderPanel();
    await userEvent.click(await screen.findByPlaceholderText('Choose a counter'));
    await userEvent.click(screen.getByRole('option', { name: 'R2 · Counter 2 (Main shop)' }));
    expect(useDevice.getState().register).toEqual({ id: 'r2', code: 'R2' });
  });

  it('warns when the chosen counter was turned off on the server', async () => {
    useDevice.setState({ register: { id: 'old', code: 'R9' } });
    renderPanel();
    expect(await screen.findByText('Counter R9 is no longer in use')).toBeInTheDocument();
  });
});
