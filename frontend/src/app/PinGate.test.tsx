import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { Me } from '@bcq/shared';
import PinGate from './PinGate';

const me = (has_pin: boolean): Me => ({
  id: 7,
  nickname: 'ใบบัว',
  age_group: 'adult',
  locale: 'th',
  prefs: {},
  phone_masked: '08x-xxx-1234',
  gp_balance: 0,
  has_pin,
  rename_notice: false,
});

function renderGate(data: Me | null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(['me'], data);
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/map']}>
        <Routes>
          <Route
            path="/map"
            element={
              <PinGate>
                <p>map page</p>
              </PinGate>
            }
          />
          <Route path="/set-pin" element={<p>set pin page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(cleanup);

describe('PinGate', () => {
  it('sends an old account without a PIN to the set-PIN page', async () => {
    renderGate(me(false));
    expect(await screen.findByText('set pin page')).toBeTruthy();
  });

  it('lets a player with a PIN through', () => {
    renderGate(me(true));
    expect(screen.getByText('map page')).toBeTruthy();
  });

  it('lets a signed-out visitor through (the page decides)', () => {
    renderGate(null);
    expect(screen.getByText('map page')).toBeTruthy();
  });
});
