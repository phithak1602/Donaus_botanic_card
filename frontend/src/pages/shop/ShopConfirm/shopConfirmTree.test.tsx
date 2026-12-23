import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RewardKind, ShopRedemptionView } from '@bcq/shared';

let redemption: ShopRedemptionView;

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        if (path === '/shop/me')
          return {
            id: 1,
            username: 'mali',
            display_name: 'มะลิ',
            shop: { id: 3, name: { th: 'ร้าน', en: 'Shop' }, kind: 'drink' },
            code: 'SHOP-03',
          };
        return redemption;
      }),
    },
  };
});

const { default: ShopConfirm } = await import('./index');

const item = (kind: RewardKind, stock: number | null): ShopRedemptionView => ({
  token: 'a'.repeat(43),
  short_code: 'AAAAAAAA',
  kind: 'item',
  status: 'issued',
  nickname: 'นักสำรวจใบไม้',
  gp: 9000,
  max_baht: null,
  min_bill_for_full: null,
  min_gp: null,
  max_percent_of_bill: 50,
  rate: { gp: 100, baht: 2 },
  reward: { id: 3, name: { th: 'รางวัล', en: 'Reward' }, stock, kind },
  expires_at: new Date(Date.now() + 600_000).toISOString(),
  seconds_left: 600,
});

function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/shop/confirm/x']}>
        <Routes>
          <Route path="/shop/confirm/:token" element={<ShopConfirm />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(cleanup);

describe('ShopConfirm item rows', () => {
  it('shows the tree line instead of the stock line for a tree reward', async () => {
    redemption = item('tree', null);
    const { container } = mount();
    await waitFor(() => expect(container.textContent).toContain('ส่งต้นไม้ 1 ต้น หัก 9,000 GP'));
    expect(container.textContent).not.toContain('คงเหลือในสต็อก');
  });

  it('still shows the stock line for another item', async () => {
    redemption = item('drink', 12);
    const { container } = mount();
    await waitFor(() => expect(container.textContent).toContain('คงเหลือในสต็อก'));
    expect(container.textContent).toContain('12 ชิ้น');
    expect(container.textContent).not.toContain('ส่งต้นไม้ 1 ต้น');
  });
});
