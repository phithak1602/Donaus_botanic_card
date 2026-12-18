import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminPinResetResponse, AdminPlayerLookup } from '@bcq/shared';

type Lookup = () => Promise<AdminPlayerLookup>;

let lookup: Lookup = () => new Promise<AdminPlayerLookup>(() => undefined);
const posts: { path: string; body: unknown }[] = [];
let resetReply: AdminPinResetResponse = { temp_code: '730591', expires_at: '2026-12-16T08:15:00.000Z', cleared: false };

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        if (path === '/admin/me') return { id: 1, username: 'counter', display_name: 'เคาน์เตอร์', role: 'staff' };
        if (path.startsWith('/admin/phone-pins?')) return lookup();
        throw new real.ApiError('NOT_FOUND', 404);
      }),
      post: vi.fn(async (path: string, body: unknown) => {
        posts.push({ path, body });
        return resetReply;
      }),
    },
  };
});

const { ApiError } = await import('@/api/client');
const { default: AdminPlayers } = await import('./index');

const found: AdminPlayerLookup = {
  phone_masked: '08x-xxx-4521',
  pin: 'set',
  locked_until: null,
  players: [
    { nickname: 'แม่มะลิ', age_group: 'adult', created_at: '2026-11-02T03:00:00.000Z', cards: 12 },
    { nickname: 'น้องข้าวหอม', age_group: 'under15', created_at: '2026-11-02T03:05:00.000Z', cards: 9 },
  ],
};

function view(phone = '0812344521') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/admin/phone-pins?phone=${phone}`]}>
        <AdminPlayers />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
  window.localStorage.clear();
  posts.length = 0;
  resetReply = { temp_code: '730591', expires_at: '2026-12-16T08:15:00.000Z', cleared: false };
});
afterEach(cleanup);

describe('AdminPlayers', () => {
  it('shows a skeleton while the lookup is pending', async () => {
    lookup = () => new Promise<AdminPlayerLookup>(() => undefined);
    view();
    expect(await screen.findByRole('status', { name: 'กำลังค้นหาผู้เล่น' })).toBeTruthy();
  });

  it('says the phone was not found on 404', async () => {
    lookup = async () => {
      throw new ApiError('NOT_FOUND', 404);
    };
    view('0810000000');
    expect(await screen.findByText(/ไม่พบเบอร์นี้ ตรวจเบอร์อีกครั้ง/)).toBeTruthy();
  });

  it('explains an invalid phone', async () => {
    lookup = async () => {
      throw new ApiError('PHONE_INVALID', 400);
    };
    view('123');
    expect(await screen.findByText('เบอร์โทรไม่ถูกต้อง ใส่เบอร์มือถือ 10 หลัก')).toBeTruthy();
  });

  it('shows the players, the PIN status and the card count', async () => {
    lookup = async () => found;
    view();
    expect(await screen.findByText('แม่มะลิ')).toBeTruthy();
    expect(screen.getByText('น้องข้าวหอม')).toBeTruthy();
    expect(screen.getByText('มี PIN')).toBeTruthy();
    expect(screen.getByText('เบอร์ 08x-xxx-4521')).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy();
    expect(screen.getAllByText('2 พ.ย. 2569', { selector: 'td' })).toHaveLength(2);
  });

  it('confirms with the masked phone, posts the reset and shows the code once', async () => {
    lookup = async () => found;
    view();
    fireEvent.click(await screen.findByRole('button', { name: 'ออกรหัสชั่วคราว' }));
    await waitFor(() => expect(document.querySelector('dialog.admin-dialog[open]')).not.toBeNull());
    const dialog = document.querySelector('dialog.admin-dialog[open]') as HTMLDialogElement;
    expect(dialog.textContent).toContain('08x-xxx-4521');
    expect(dialog.textContent).toContain('รหัสใช้ได้ 15 นาที');
    const confirm = Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === 'ออกรหัสชั่วคราว');
    expect(confirm).toBeTruthy();
    fireEvent.click(confirm as HTMLButtonElement);
    await waitFor(() => expect(posts).toEqual([{ path: '/admin/phone-pins/reset', body: { phone: '0812344521' } }]));
    expect(await screen.findByText('730591')).toBeTruthy();
    expect(screen.getByText(/ให้ผู้เล่นใส่รหัสนี้ในช่อง PIN/)).toBeTruthy();
  });

  it('drops the shown code and the old phone when the top bar searches another phone', async () => {
    lookup = async () => found;
    view();
    fireEvent.click(await screen.findByRole('button', { name: 'ออกรหัสชั่วคราว' }));
    await waitFor(() => expect(document.querySelector('dialog.admin-dialog[open]')).not.toBeNull());
    const dialog = document.querySelector('dialog.admin-dialog[open]') as HTMLDialogElement;
    const confirm = Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === 'ออกรหัสชั่วคราว');
    fireEvent.click(confirm as HTMLButtonElement);
    expect(await screen.findByText('730591')).toBeTruthy();
    const top = screen.getByRole('searchbox', { name: 'ค้นหาผู้เล่นด้วยเบอร์โทร' });
    fireEvent.change(top, { target: { value: '0899998888' } });
    fireEvent.submit(top.closest('form') as HTMLFormElement);
    await waitFor(() => expect(screen.queryByText('730591')).toBeNull());
    expect((screen.getByLabelText('เบอร์โทรผู้เล่น') as HTMLInputElement).value).toBe('0899998888');
  });

  it('offers to clear the PIN when the phone has no players', async () => {
    lookup = async () => ({ phone_masked: '08x-xxx-9999', pin: 'set', locked_until: null, players: [] });
    view('0812349999');
    expect(await screen.findByRole('button', { name: 'ล้าง PIN' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'ออกรหัสชั่วคราว' })).toBeNull();
  });
});
