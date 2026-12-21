import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateOrderRequest, Me, PublicSettings } from '@bcq/shared';
import { DEFAULT_SETTINGS, maxAtkByMode } from '@bcq/shared';

type Resolver = (v: unknown) => void;
let pending: Resolver | null = null;
const post = vi.fn((_path: string, _body?: unknown): Promise<unknown> => new Promise((resolve) => (pending = resolve)));

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        throw new Error(`unexpected GET ${path}`);
      }),
      post: (path: string, body?: unknown) => post(path, body),
    },
  };
});

const { default: Payment } = await import('./index');

const player: Me = {
  id: 7,
  nickname: 'ใบบัว',
  age_group: 'adult',
  locale: 'th',
  prefs: {},
  phone_masked: '08x-xxx-1234',
  gp_balance: 0,
  has_pin: true,
  rename_notice: false,
};

function publicSettings(free: boolean): PublicSettings {
  const s = DEFAULT_SETTINGS;
  return {
    prices: s.prices,
    group_sizes: s.group_sizes,
    atk_table: s.atk_table,
    gp_rate: s.gp_rate,
    redeem: s.redeem,
    languages: s.languages,
    park_hours: s.park_hours,
    replays_per_day: s.replays_per_day,
    duel: s.duel,
    checkin_token_minutes: s.checkin_token_minutes,
    max_atk: maxAtkByMode(s.atk_table),
    gp_sources: { quiz: 20, checkin: 20, scan: 5, duel_win: 10, duel_daily_cap: 30 },
    free_play: free,
    play_zone: null,
  };
}

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

function renderPayment() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(['me'], player);
  qc.setQueryData(['settings', 'public'], publicSettings(true));
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/start/pay']}>
        <Routes>
          <Route path="/start/pay" element={<Payment />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return qc;
}

beforeEach(() => {
  sessionStorage.clear();
  post.mockClear();
  pending = null;
});
afterEach(cleanup);

describe('Payment while play is free', () => {
  it('shows a summary and one button, with no price, QR, card or invoice form', () => {
    sessionStorage.setItem(
      'bcq.flow',
      JSON.stringify({ kind: 'school', mode: 'hard', seats: 30, groupName: 'โรงเรียนบ้านป่า' }),
    );
    renderPayment();
    expect(screen.getByTestId('free-pay')).toBeTruthy();
    expect(screen.getByTestId('day-pass').textContent).toBe('payment_day_pass_d');
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByText('payment_amount')).toBeNull();
    expect(screen.queryByText('payment_inv_org')).toBeNull();
    expect(screen.queryByAltText('PromptPay QR')).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(post).not.toHaveBeenCalled();
  });

  it('creates one free order, locks the button while it is sent, then continues to PaySuccess', async () => {
    sessionStorage.setItem('bcq.flow', JSON.stringify({ kind: 'team', mode: 'medium', seats: 4, groupName: 'ทีมบัว' }));
    renderPayment();
    const button = screen.getByRole('button', { name: 'payment_free_start' });
    const before = button.textContent;
    await act(async () => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    expect(post).toHaveBeenCalledTimes(1);
    const body = post.mock.calls[0]?.[1] as CreateOrderRequest;
    expect(post.mock.calls[0]?.[0]).toBe('/orders');
    expect(body).toEqual({ kind: 'team', mode: 'medium', seats: 4, method: 'free', group_name: 'ทีมบัว' });
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.textContent).toBe(before);
    await act(async () => {
      pending?.({ order: { id: 55, status: 'paid', amount: 0 } });
    });
    expect(screen.getByTestId('where').textContent).toBe('/start/pay/success?order=55');
    expect(JSON.parse(sessionStorage.getItem('bcq.flow') ?? '{}').orderId).toBe(55);
  });
});
