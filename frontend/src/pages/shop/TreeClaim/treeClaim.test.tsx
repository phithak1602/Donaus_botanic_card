import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TreeClaimView } from '@bcq/shared';

const TOKEN = 'a'.repeat(43);

const view = (over: Partial<TreeClaimView> = {}): TreeClaimView => ({
  status: 'issued',
  reward_name: 'ต้นไม้ 1 ต้น',
  nickname: 'นักสำรวจใบไม้',
  phone_last4: '1234',
  created_at: '2026-12-23T03:00:00.000Z',
  expires_at: '2026-12-23T03:15:00.000Z',
  redeemed_at: null,
  seconds_left: 600,
  ...over,
});

let getResult: () => Promise<TreeClaimView>;
let postResult: () => Promise<TreeClaimView>;
const gets: string[] = [];
const posts: string[] = [];

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        gets.push(path);
        return getResult();
      }),
      post: vi.fn(async (path: string) => {
        posts.push(path);
        return postResult();
      }),
    },
  };
});

const { ApiError } = await import('@/api/client');
const { default: TreeClaim } = await import('./index');
const { redeemCodeFrom } = await import('../_shared/code');

function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/t/${TOKEN}`]}>
        <Routes>
          <Route path="/t/:token" element={<TreeClaim />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  gets.length = 0;
  posts.length = 0;
  getResult = async () => view();
  postResult = async () => view({ status: 'redeemed', redeemed_at: '2026-12-23T03:05:00.000Z' });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const found = (text: string) =>
  Array.from(document.body.querySelectorAll('*')).some(
    (el) => el.textContent === text && Array.from(el.children).every((c) => c.textContent !== text),
  );

const seen = (text: string) => waitFor(() => expect(found(text)).toBe(true));

const sendButton = () => screen.findByRole('button', { name: 'ส่งต้นไม้ให้ผู้เล่นแล้ว' });

describe('redeemCodeFrom', () => {
  it('reads the token from a /t/<token> link', () => {
    expect(redeemCodeFrom(`https://x/t/${TOKEN}`)).toBe(TOKEN);
  });
});

describe('TreeClaim', () => {
  it('shows who the tree is for, the phone ending, the QR time and the button', async () => {
    mount();
    await sendButton();
    await seen('ส่งต้นไม้ให้ผู้เล่น');
    await seen('นักสำรวจใบไม้');
    await seen('เบอร์ลงท้าย 1234');
    await seen('สร้าง QR เมื่อ 10:00 น.');
    await seen('เหลือเวลา 10 นาที');
    expect(gets).toEqual([`/trees/claim/${TOKEN}`]);
  });

  it('two quick presses send one POST and show the success view', async () => {
    let release: (v: TreeClaimView) => void = () => {};
    postResult = () => new Promise((r) => (release = r));
    mount();
    const btn = await sendButton();
    const box = (b: HTMLElement) => [b.style.width, b.style.height, b.style.padding, b.style.fontSize, b.textContent];
    const before = box(btn);
    const rect = btn.getBoundingClientRect();
    fireEvent.click(btn);
    fireEvent.click(btn);
    await waitFor(() => expect(posts.length).toBe(1));
    expect(box(screen.getByRole('button', { name: 'ส่งต้นไม้ให้ผู้เล่นแล้ว' }))).toEqual(before);
    expect(btn.getBoundingClientRect()).toEqual(rect);
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    await act(async () => release(view({ status: 'redeemed', redeemed_at: '2026-12-23T03:05:00.000Z' })));
    await seen('ส่งต้นไม้แล้ว');
    await seen('เมื่อ 10:05 น.');
    await seen('ให้ต้นไม้ผู้เล่นได้เลย');
  });

  it('shows the used view with the handover time', async () => {
    getResult = async () => view({ status: 'redeemed', redeemed_at: '2026-12-23T03:05:00.000Z' });
    mount();
    await seen('QR นี้ใช้ไปแล้ว');
    await seen('ส่งต้นไม้ไปเมื่อ 10:05 น. ห้ามส่งซ้ำ');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the expired view', async () => {
    getResult = async () => view({ status: 'expired', seconds_left: 0 });
    mount();
    await seen('QR หมดอายุแล้ว');
    await seen('ให้ผู้เล่นกดแลกต้นไม้ใหม่ในหน้ารางวัล');
  });

  it('shows the not found view', async () => {
    getResult = async () => {
      throw new ApiError('REDEEM_NOT_FOUND', 404);
    };
    mount();
    await seen('ไม่พบ QR ต้นไม้นี้');
    await seen('ให้ผู้เล่นเปิด QR จากหน้ารางวัลอีกครั้ง');
  });

  it('shows the closed view', async () => {
    getResult = async () => {
      throw new ApiError('TREE_CLAIM_CLOSED', 403);
    };
    mount();
    await seen('จุดนี้ต้องสแกนด้วยเครื่องของร้าน');
    await seen('เข้าสู่ระบบร้านค้า แล้วสแกนจากหน้าสแกน');
  });

  it('keeps the button and shows the sold out sentence', async () => {
    postResult = async () => {
      throw new ApiError('TREE_SOLD_OUT_TODAY', 409);
    };
    mount();
    fireEvent.click(await sendButton());
    await seen('ต้นไม้ของวันนี้หมดแล้ว ห้ามส่งต้นไม้');
    expect(screen.getByRole('button', { name: 'ส่งต้นไม้ให้ผู้เล่นแล้ว' })).toBeTruthy();
  });

  it('shows the GP sentence for GP_NOT_ENOUGH', async () => {
    postResult = async () => {
      throw new ApiError('GP_NOT_ENOUGH', 409);
    };
    mount();
    fireEvent.click(await sendButton());
    await seen('ผู้เล่นมี GP ไม่พอแล้ว ห้ามส่งต้นไม้');
  });

  it('unlocks the button for one more try after an unknown error', async () => {
    postResult = async () => {
      throw new ApiError('INTERNAL', 500);
    };
    mount();
    fireEvent.click(await sendButton());
    await seen('ยืนยันไม่สำเร็จ ลองกดอีกครั้ง ถ้ายังไม่ได้ ห้ามส่งต้นไม้');
    await waitFor(() => expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(posts.length).toBe(2));
  });

  it('shows the used view when the POST says it was used before this page pressed', async () => {
    postResult = async () => {
      throw new ApiError('REDEEM_USED', 409);
    };
    mount();
    const btn = await sendButton();
    getResult = async () => view({ status: 'redeemed', redeemed_at: new Date(Date.now() - 10 * 60_000).toISOString() });
    fireEvent.click(btn);
    await seen('QR นี้ใช้ไปแล้ว');
    expect(found('ส่งต้นไม้แล้ว')).toBe(false);
  });

  it('shows the success view when the POST got no answer but the QR is now redeemed', async () => {
    postResult = async () => {
      throw new ApiError('OFFLINE', 0);
    };
    mount();
    const btn = await sendButton();
    getResult = async () => view({ status: 'redeemed', redeemed_at: new Date(Date.now() + 1000).toISOString() });
    fireEvent.click(btn);
    await seen('ส่งต้นไม้แล้ว');
    await seen('ให้ต้นไม้ผู้เล่นได้เลย');
    expect(found('QR นี้ใช้ไปแล้ว')).toBe(false);
    expect(gets.length).toBe(2);
  });

  it('shows the success view when this press says used and the handover is from this press', async () => {
    postResult = async () => {
      throw new ApiError('REDEEM_USED', 409);
    };
    mount();
    const btn = await sendButton();
    getResult = async () => view({ status: 'redeemed', redeemed_at: new Date(Date.now() + 1000).toISOString() });
    fireEvent.click(btn);
    await seen('ส่งต้นไม้แล้ว');
    expect(found('QR นี้ใช้ไปแล้ว')).toBe(false);
  });

  it('allows for a phone clock up to two minutes ahead of the server', async () => {
    postResult = async () => {
      throw new ApiError('OFFLINE', 0);
    };
    mount();
    const btn = await sendButton();
    getResult = async () => view({ status: 'redeemed', redeemed_at: new Date(Date.now() - 90_000).toISOString() });
    fireEvent.click(btn);
    await seen('ส่งต้นไม้แล้ว');
  });

  it('shows the success view when a second press says used and the handover came after the first press', async () => {
    let calls = 0;
    postResult = async () => {
      calls += 1;
      throw calls === 1 ? new ApiError('INTERNAL', 500) : new ApiError('REDEEM_USED', 409);
    };
    mount();
    fireEvent.click(await sendButton());
    await seen('ยืนยันไม่สำเร็จ ลองกดอีกครั้ง ถ้ายังไม่ได้ ห้ามส่งต้นไม้');
    getResult = async () => view({ status: 'redeemed', redeemed_at: new Date().toISOString() });
    await waitFor(() => expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button'));
    await seen('ส่งต้นไม้แล้ว');
    expect(found('QR นี้ใช้ไปแล้ว')).toBe(false);
  });

  it('switches to the expired view and drops the button when the POST says the QR expired', async () => {
    postResult = async () => {
      throw new ApiError('REDEEM_EXPIRED', 409);
    };
    mount();
    fireEvent.click(await sendButton());
    await seen('QR หมดอายุแล้ว');
    await seen('ให้ผู้เล่นกดแลกต้นไม้ใหม่ในหน้ารางวัล');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('counts down locally and switches to expired at zero without a request', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    getResult = async () => view({ seconds_left: 61 });
    mount();
    await sendButton();
    expect(found('เหลือเวลา 2 นาที')).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(found('เหลือเวลา 1 นาที')).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(found('QR หมดอายุแล้ว')).toBe(true);
    expect(gets.length).toBe(1);
  });
});
