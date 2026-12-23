import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RedemptionStatus, RewardsResponse, TreeBlock, TreeView } from '@bcq/shared';
import { ApiError } from '@/api/client';
import thai from '../../../../public/locales/th.json';

const server = vi.hoisted(() => ({
  rewards: vi.fn(),
  status: vi.fn(),
  redeem: vi.fn(),
}));

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: async (path: string) => {
        if (path === '/rewards') return server.rewards();
        if (path.startsWith('/redemptions/')) return server.status();
        throw new real.ApiError('NOT_FOUND', 404);
      },
      post: async (path: string, body: unknown) => {
        if (path === '/redemptions') return server.redeem(body);
        throw new real.ApiError('NOT_FOUND', 404);
      },
    },
  };
});

vi.mock('socket.io-client', () => ({
  io: () => ({ on: () => undefined, emit: () => undefined, disconnect: () => undefined }),
}));

vi.mock('@/components/QrImage', () => ({
  QrImage: ({ value }: { value: string }) => <span data-testid="qr" data-value={value} />,
}));

const { default: Rewards } = await import('./index');
const { default: RedeemQR } = await import('../RedeemQR/index');

const TREE: TreeView = {
  reward_id: 9,
  name: { th: 'ต้นไม้ 1 ต้น', en: 'One tree', zh: '一棵树' },
  price_gp: 9000,
  left_today: 20,
  total: 100,
  given_total: 3,
  pickup: { th: 'แปลงปลูกหน้าเรือนกระจก', en: '', zh: '' },
  block: null,
  missing_gp: 0,
  qr_minutes: 15,
};

function answer(tree: TreeView | null): RewardsResponse {
  return {
    gp_balance: 9500,
    reserved: 0,
    available: 9500,
    available_baht: 190,
    rate: { gp: 100, baht: 2 },
    rules: { min_gp: 500, step_gp: 100, max_percent_of_bill: 50, token_minutes: 5 },
    options: [500],
    discount_on: true,
    items: [],
    pending: [],
    recent: [],
    wallpapers: [],
    tree,
  };
}

beforeAll(async () => {
  await i18n.use(initReactI18next).init({ lng: 'th', resources: { th: { translation: thai } } });
});

beforeEach(() => {
  server.rewards.mockReset().mockImplementation(() => answer(TREE));
  server.status.mockReset();
  server.redeem.mockReset();
});

afterEach(cleanup);

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function openRewards() {
  return render(
    <QueryClientProvider client={client()}>
      <MemoryRouter initialEntries={['/rewards']}>
        <Routes>
          <Route path="/rewards" element={<Rewards />} />
          <Route path="/rewards/redeem/:token" element={<span>qr page</span>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function openQr(status: Partial<RedemptionStatus>) {
  const base: RedemptionStatus = {
    token: 'TOKEN43TOKEN43TOKEN43TOKEN43TOKEN43TOKEN43A',
    short_code: 'TOKEN43T',
    status: 'issued',
    kind: 'item',
    gp: 9000,
    baht: null,
    reward: { id: 9, name: TREE.name, kind: 'tree' },
    expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
    redeemed_at: null,
    shop: null,
    bill_amount: null,
  };
  server.status.mockImplementation(() => ({ ...base, ...status }));
  return render(
    <QueryClientProvider client={client()}>
      <MemoryRouter initialEntries={[`/rewards/redeem/${base.token}`]}>
        <Routes>
          <Route path="/rewards/redeem/:token" element={<RedeemQR />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const tile = () => screen.findByTestId('tree-tile');
const redeemButton = () => screen.queryByRole('button', { name: 'แลกต้นไม้' });

describe('the tree tile in the rewards page', () => {
  it("shows today's price, the trees left and the pickup place", async () => {
    openRewards();
    const el = await tile();
    expect(el.textContent).toContain('9,000 GP');
    expect(el.textContent).toContain('วันนี้เหลือ 20 ต้น');
    expect(el.textContent).toContain('แปลงปลูกหน้าเรือนกระจก');
    expect(redeemButton()).not.toBeNull();
  });

  it('is absent when there is no tree', async () => {
    server.rewards.mockImplementation(() => answer(null));
    openRewards();
    await screen.findByText('ใช้ส่วนลด');
    expect(screen.queryByTestId('tree-tile')).toBeNull();
  });

  const SENTENCES: [TreeBlock, number, string][] = [
    ['GP_NOT_ENOUGH', 1200, 'ขาดอีก 1,200 GP'],
    ['TREE_PHONE_LIMIT', 0, 'เบอร์นี้รับต้นไม้วันนี้แล้ว มารับใหม่พรุ่งนี้'],
    ['TREE_SOLD_OUT_TODAY', 0, 'ต้นไม้วันนี้หมดแล้ว พรุ่งนี้มีเพิ่ม'],
    ['TREE_ALL_GIVEN', 0, 'แจกต้นไม้ครบ 100 ต้นแล้ว'],
    ['TREE_REVIEW_PENDING', 0, 'ผลการเล่นบางรอบรอเจ้าหน้าที่ตรวจ ตรวจเสร็จแล้วจึงแลกต้นไม้ได้'],
  ];

  it.each(SENTENCES)('shows the sentence for %s and no redeem button', async (block, missing, sentence) => {
    server.rewards.mockImplementation(() => answer({ ...TREE, block, missing_gp: missing }));
    openRewards();
    const el = await tile();
    expect(el.textContent).toContain(sentence);
    expect(redeemButton()).toBeNull();
  });

  it("keeps the pickup line's space when the place is empty", async () => {
    server.rewards.mockImplementation(() => answer({ ...TREE, pickup: { th: '', en: '', zh: '' } }));
    openRewards();
    const line = await screen.findByTestId('tree-pickup');
    expect(line.textContent?.trim()).toBe('');
  });

  it("opens the confirm sheet and asks for the tree's reward id", async () => {
    server.redeem.mockResolvedValue({
      token: 'NEWTOKEN',
      short_code: 'NEWTOKEN',
      expires_at: new Date(Date.now() + 900_000).toISOString(),
      kind: 'item',
      gp: 9000,
      baht: null,
      reward: { id: 9, name: TREE.name, kind: 'tree' },
    });
    openRewards();
    await tile();
    fireEvent.click(redeemButton()!);
    fireEvent.click(await screen.findByTestId('reward-confirm'));
    await waitFor(() => expect(server.redeem).toHaveBeenCalledWith({ kind: 'item', reward_id: 9 }));
    await screen.findByText('qr page');
  });

  it('tells the player to show the QR at the pickup point, not a shop, in the sheet', async () => {
    openRewards();
    await tile();
    fireEvent.click(redeemButton()!);
    const sheet = await screen.findByTestId('reward-sheet');
    expect(sheet.textContent).toContain('ให้เจ้าหน้าที่ที่จุดรับต้นไม้สแกน QR นี้');
    expect(sheet.textContent).toContain('15 นาที');
    expect(sheet.textContent).not.toContain('ร้าน');
  });

  it('shows the tree sentence and refetches when the server refuses with a tree code', async () => {
    server.redeem.mockRejectedValue(new ApiError('TREE_SOLD_OUT_TODAY', 409));
    openRewards();
    await tile();
    fireEvent.click(redeemButton()!);
    fireEvent.click(await screen.findByTestId('reward-confirm'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('ต้นไม้วันนี้หมดแล้ว พรุ่งนี้มีเพิ่ม');
    await waitFor(() => expect(server.rewards.mock.calls.length).toBeGreaterThan(1));
  });

  it('keeps the usual not-enough-GP message when the tree fails with GP_NOT_ENOUGH', async () => {
    server.redeem.mockRejectedValue(new ApiError('GP_NOT_ENOUGH', 409));
    openRewards();
    await tile();
    fireEvent.click(redeemButton()!);
    fireEvent.click(await screen.findByTestId('reward-confirm'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('GP ไม่พอ');
  });
});

describe('the QR screen', () => {
  it('encodes the hand-over link for a tree and tells the player to show it to the staff', async () => {
    openQr({});
    const qr = await screen.findByTestId('qr');
    expect(qr.getAttribute('data-value')).toBe(
      `${window.location.origin}/t/TOKEN43TOKEN43TOKEN43TOKEN43TOKEN43TOKEN43A`,
    );
    expect(document.body.textContent).toContain('ให้เจ้าหน้าที่ที่จุดรับต้นไม้สแกน QR นี้');
  });

  it('keeps the bare token for any other reward', async () => {
    openQr({ reward: { id: 3, name: { th: 'เครื่องดื่ม', en: 'Drink', zh: '饮料' }, kind: 'drink' } });
    const qr = await screen.findByTestId('qr');
    expect(qr.getAttribute('data-value')).toBe('TOKEN43TOKEN43TOKEN43TOKEN43TOKEN43TOKEN43A');
    expect(document.body.textContent).not.toContain('จุดรับต้นไม้');
  });

  it('waits for the staff for a tree and for the shop for a discount', async () => {
    openQr({});
    await screen.findByTestId('qr');
    expect(document.body.textContent).toContain('รอเจ้าหน้าที่สแกน');
    expect(document.body.textContent).not.toContain('รอร้านสแกน');
    cleanup();
    openQr({ kind: 'discount', reward: null, baht: 30 });
    await screen.findByTestId('qr');
    expect(document.body.textContent).toContain('รอร้านสแกน');
  });

  it('counts the ring down from 15 minutes for a tree', async () => {
    openQr({ expires_at: new Date(Date.now() + 10 * 60_000).toISOString() });
    await screen.findByTestId('qr');
    const ring = document.querySelector('circle[stroke-dasharray]');
    const offset = Number(ring?.getAttribute('stroke-dashoffset'));
    expect(offset).toBeGreaterThan(55);
    expect(offset).toBeLessThan(70);
  });

  it('says the tree was received once it is redeemed', async () => {
    openQr({ status: 'redeemed', redeemed_at: new Date().toISOString() });
    await screen.findByText('รับต้นไม้แล้ว');
  });
});
