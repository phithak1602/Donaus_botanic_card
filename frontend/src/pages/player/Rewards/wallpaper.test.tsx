import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OwnedWallpaper, RewardItemView, RewardsResponse, WallpaperRedemptionRequest } from '@bcq/shared';
import { ApiError } from '@/api/client';
import thai from '../../../../public/locales/th.json';

const server = vi.hoisted(() => ({
  rewards: vi.fn(),
  redeem: vi.fn(),
  file: vi.fn(),
}));

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: async (path: string) => {
        if (path === '/rewards') return server.rewards();
        throw new real.ApiError('NOT_FOUND', 404);
      },
      post: async (path: string, body: unknown) => {
        if (path === '/redemptions/wallpaper') return server.redeem(body);
        throw new real.ApiError('NOT_FOUND', 404);
      },
      blob: async (path: string) => server.file(path),
    },
  };
});

const { default: Rewards } = await import('./index');

const NAME = { th: 'วอลเปเปอร์ชมพูนุช', en: 'Chompoonut wallpaper', zh: '壁纸' };

const wallpaper: RewardItemView = {
  id: 7,
  name: NAME,
  cost_gp: 400,
  stock: null,
  available: true,
  shop: null,
  image: '/uploads/tile.png',
  kind: 'wallpaper',
  owned: false,
};

const mine: OwnedWallpaper = {
  id: 31,
  reward_id: 7,
  name: NAME,
  image: '/uploads/tile.png',
  redeemed_at: '2026-12-21T04:00:00.000Z',
};

function answer(over: Partial<RewardsResponse> = {}): RewardsResponse {
  return {
    gp_balance: 2200,
    reserved: 0,
    available: 2200,
    available_baht: 44,
    rate: { gp: 100, baht: 2 },
    rules: { min_gp: 500, step_gp: 100, max_percent_of_bill: 50, token_minutes: 5 },
    options: [500, 600],
    discount_on: true,
    items: [wallpaper],
    pending: [],
    recent: [],
    wallpapers: [],
    tree: null,
    ...over,
  };
}

const owned = () =>
  answer({ gp_balance: 1800, available: 1800, items: [{ ...wallpaper, owned: true }], wallpapers: [mine] });

beforeAll(async () => {
  await i18n.use(initReactI18next).init({ lng: 'th', resources: { th: { translation: thai } } });
});

let saved: { name: string }[];

beforeEach(() => {
  saved = [];
  server.rewards.mockReset().mockImplementation(() => answer());
  server.redeem.mockReset().mockResolvedValue({ ...mine, gp: 400, gp_balance: 1800 });
  server.file.mockReset().mockResolvedValue(new Blob(['x'], { type: 'image/png' }));
  URL.createObjectURL = vi.fn(() => 'blob:wallpaper');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function open() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/rewards']}>
        <Routes>
          <Route path="/rewards" element={<Rewards />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function openSheet() {
  open();
  fireEvent.click(await screen.findByTestId('reward-tile'));
  return screen.findByRole('dialog');
}

const confirm = () => screen.getByRole<HTMLButtonElement>('button', { name: 'ยืนยันแลก 400 GP' });

describe('a wallpaper in the rewards page', () => {
  it('shows the picture, the points left and that no shop is needed before asking to confirm', async () => {
    const sheet = await openSheet();
    expect(within(sheet).getByRole('heading').textContent).toBe(NAME.th);
    expect(sheet.querySelector('img')?.getAttribute('src')).toBe('/uploads/tile.png');
    expect(sheet.textContent).toContain('2,200 GP');
    expect(sheet.textContent).toContain('ไม่ต้องไปที่ร้าน');
    expect(sheet.textContent).not.toContain('QR');
    expect(confirm().disabled).toBe(false);
  });

  it('is redeemed once by two quick taps and can be saved at once', async () => {
    await openSheet();
    const button = confirm();
    server.rewards.mockImplementation(owned);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByRole('heading', { name: 'แลกสำเร็จ' })).toBeTruthy();
    expect(server.redeem).toHaveBeenCalledTimes(1);
    expect(server.redeem).toHaveBeenCalledWith({
      reward_id: 7,
      cost_gp: 400,
    } satisfies WallpaperRedemptionRequest);

    await screen.findByTestId('my-wallpapers');
    const done = screen.getByRole('dialog');
    fireEvent.click(within(done).getByRole('button', { name: 'บันทึกรูปลงเครื่อง' }));
    await waitFor(() => expect(saved).toEqual([{ name: 'botanic-wallpaper-31.png' }]));
    expect(server.file).toHaveBeenCalledWith('/redemptions/31/file');

    fireEvent.click(within(done).getByRole('button', { name: 'กลับไปหน้าของรางวัล' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says how many points are missing and cannot be confirmed', async () => {
    server.rewards.mockImplementation(() => answer({ available: 150, items: [{ ...wallpaper, available: false }] }));
    const sheet = await openSheet();
    const button = within(sheet).getByRole<HTMLButtonElement>('button', { name: 'ยังขาดอีก 250 GP' });
    expect(button.disabled).toBe(true);
  });

  it('says so when it is out of stock', async () => {
    server.rewards.mockImplementation(() => answer({ items: [{ ...wallpaper, stock: 0, available: false }] }));
    const sheet = await openSheet();
    expect(within(sheet).getByRole<HTMLButtonElement>('button', { name: 'ของหมดแล้ว' }).disabled).toBe(true);
  });

  it('asks again with the new price when staff changed it meanwhile', async () => {
    await openSheet();
    server.redeem.mockRejectedValue(new ApiError('REWARD_CHANGED', 409));
    server.rewards.mockImplementation(() => answer({ items: [{ ...wallpaper, cost_gp: 500 }] }));
    fireEvent.click(confirm());
    expect((await screen.findByRole('alert')).textContent).toBe('แต้มที่ใช้แลกเปลี่ยนไปแล้ว ดูตัวเลขใหม่ก่อนกดยืนยัน');
    expect(await screen.findByRole('button', { name: 'ยืนยันแลก 500 GP' })).toBeTruthy();
  });
});

describe('wallpapers already redeemed', () => {
  it('leave the list to redeem and are saved again without asking for points', async () => {
    server.rewards.mockImplementation(owned);
    open();
    const section = await screen.findByTestId('my-wallpapers');
    expect(screen.queryByTestId('reward-tile')).toBeNull();
    expect(section.textContent).toContain(NAME.th);
    fireEvent.click(within(section).getByRole('button', { name: `บันทึกรูปลงเครื่อง ${NAME.th}` }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(server.redeem).not.toHaveBeenCalled();
  });

  it('stay when staff deleted the reward', async () => {
    server.rewards.mockImplementation(() => answer({ items: [], wallpapers: [{ ...mine, image: null }] }));
    open();
    const section = await screen.findByTestId('my-wallpapers');
    expect(within(section).getByRole('button')).toBeTruthy();
  });

  it('fetch the file once while it is loading, and say what to do when it fails', async () => {
    server.rewards.mockImplementation(owned);
    let fail: (e: Error) => void = () => undefined;
    server.file.mockImplementation(() => new Promise((_, reject) => (fail = reject)));
    open();
    const section = await screen.findByTestId('my-wallpapers');
    const button = within(section).getByRole<HTMLButtonElement>('button');
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(button.disabled).toBe(true));
    expect(server.file).toHaveBeenCalledTimes(1);
    await act(async () => fail(new ApiError('WALLPAPER_FILE_MISSING', 404)));
    expect((await within(section).findByRole('alert')).textContent).toBe('โหลดรูปไม่สำเร็จ ลองใหม่อีกครั้ง');
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await act(async () => fail(new ApiError('OFFLINE', 0)));
    expect((await within(section).findByRole('alert')).textContent).toBe('ไม่มีอินเทอร์เน็ต ต่อเน็ตแล้วลองใหม่');
    expect(saved).toEqual([]);
  });
});

describe('saving a wallpaper on an iPhone', () => {
  const share = vi.fn<(data: { files: File[] }) => Promise<void>>();
  const refused = (name: string) => new DOMException('x', name);

  beforeEach(() => {
    share.mockReset().mockResolvedValue(undefined);
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)');
    Object.assign(navigator, { share, canShare: () => true });
    server.rewards.mockImplementation(owned);
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'share');
    Reflect.deleteProperty(navigator, 'canShare');
  });

  const mineSection = async () => {
    open();
    const section = await screen.findByTestId('my-wallpapers');
    return { section, button: within(section).getByRole<HTMLButtonElement>('button') };
  };
  const redeemed = async () => {
    server.rewards.mockImplementation(() => answer());
    await openSheet();
    server.rewards.mockImplementation(owned);
    fireEvent.click(confirm());
    await screen.findByRole('heading', { name: 'แลกสำเร็จ' });
    return within(screen.getByRole('dialog')).getByRole<HTMLButtonElement>('button', { name: 'บันทึกรูปลงเครื่อง' });
  };

  it('asks for one more tap when the first one has expired, and that tap shares the file already loaded', async () => {
    share.mockRejectedValueOnce(refused('NotAllowedError'));
    const { section, button } = await mineSection();
    fireEvent.click(button);
    await waitFor(() => expect(section.textContent).toContain('รูปพร้อมแล้ว กดบันทึกรูปอีกครั้ง'));
    expect(saved).toEqual([]);
    fireEvent.click(button);
    await waitFor(() => expect(section.textContent).toContain('บันทึกแล้ว'));
    expect(server.file).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledTimes(2);
    expect(share.mock.calls[1][0].files[0].name).toBe('botanic-wallpaper-31.png');
    expect(saved).toEqual([]);
  });

  it('downloads the file when the phone refuses to share a second time', async () => {
    share.mockRejectedValueOnce(refused('NotAllowedError')).mockRejectedValueOnce(refused('NotAllowedError'));
    const { section, button } = await mineSection();
    fireEvent.click(button);
    await waitFor(() => expect(section.textContent).toContain('รูปพร้อมแล้ว กดบันทึกรูปอีกครั้ง'));
    fireEvent.click(button);
    await waitFor(() => expect(section.textContent).toContain('บันทึกแล้ว'));
    expect(saved).toEqual([{ name: 'botanic-wallpaper-31.png' }]);
  });

  it('says nothing when the player closes the share sheet', async () => {
    share.mockRejectedValueOnce(refused('AbortError'));
    const { section, button } = await mineSection();
    fireEvent.click(button);
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(button.disabled).toBe(false));
    expect(section.textContent).toContain('โหลดซ้ำได้ ไม่หักแต้มอีก');
    expect(saved).toEqual([]);
  });

  it('loads the file as soon as the redeemed sheet opens, so the first tap shares it', async () => {
    const button = await redeemed();
    await waitFor(() => expect(server.file).toHaveBeenCalledTimes(1));
    expect(share).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(server.file).toHaveBeenCalledTimes(1);
  });

  it('stays silent when loading ahead fails, and the tap loads it again', async () => {
    server.file.mockRejectedValueOnce(new ApiError('OFFLINE', 0));
    const button = await redeemed();
    await waitFor(() => expect(server.file).toHaveBeenCalledTimes(1));
    await act(async () => undefined);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(button);
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(server.file).toHaveBeenCalledTimes(2);
  });
});

describe('the rewards page when staff closed what can be redeemed', () => {
  it('hides the shop discount when it is switched off and keeps the rewards', async () => {
    server.rewards.mockImplementation(() => answer({ discount_on: false }));
    open();
    expect(await screen.findByTestId('reward-tile')).toBeTruthy();
    expect(screen.queryByText('ส่วนลดที่ร้านในสวน')).toBeNull();
    expect(screen.queryByRole('button', { name: 'ใช้ส่วนลด' })).toBeNull();
    expect(screen.queryByText('ตอนนี้ยังไม่มีรางวัล')).toBeNull();
  });

  it('hides the baht value of GP while the shop discount is off', async () => {
    server.rewards.mockImplementation(() => answer({ discount_on: false }));
    open();
    expect(await screen.findByText('2,200')).toBeTruthy();
    expect(screen.queryByText('GP = 44 ฿')).toBeNull();
  });

  it('shows the baht value of GP while the shop discount is on', async () => {
    open();
    expect(await screen.findByText('GP = 44 ฿')).toBeTruthy();
  });

  it('says there are no rewards yet when the discount and every reward are closed', async () => {
    server.rewards.mockImplementation(() => answer({ discount_on: false, items: [] }));
    open();
    expect(await screen.findByText('ตอนนี้ยังไม่มีรางวัล')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('ตอนนี้ยังไม่มีรางวัลสะสม GP ไว้ก่อน เมื่อสวนเปิดให้แลกจะเห็นที่หน้านี้');
    expect(screen.queryByText('ส่วนลดที่ร้านในสวน')).toBeNull();
  });

  it('keeps the shop discount when only the rewards are closed', async () => {
    server.rewards.mockImplementation(() => answer({ items: [] }));
    open();
    expect(await screen.findByRole('button', { name: 'ใช้ส่วนลด' })).toBeTruthy();
    expect(screen.queryByText('ตอนนี้ยังไม่มีรางวัล')).toBeNull();
  });
});
