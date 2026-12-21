import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminRewardRow } from '@bcq/shared';

const rows: AdminRewardRow[] = [
  {
    id: 1,
    name_th: 'ส่วนลด 10%',
    name_en: null,
    name_zh: null,
    cost_gp: 800,
    stock: 200,
    kind: null,
    image: null,
    active: true,
    sort_order: 1,
    redeemed: 3,
  },
  {
    id: 2,
    name_th: 'เครื่องดื่ม 1 แก้ว',
    name_en: null,
    name_zh: null,
    cost_gp: 1300,
    stock: null,
    kind: null,
    image: null,
    active: false,
    sort_order: 2,
    redeemed: 0,
  },
];

const patches: { path: string; body: unknown }[] = [];
let patchReply: (path: string, body: { active: boolean }) => Promise<AdminRewardRow> = async (path, body) => {
  const id = Number(path.split('/').pop());
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error('no row');
  return { ...row, active: body.active };
};

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        if (path === '/admin/rewards') return rows;
        throw new real.ApiError('NOT_FOUND', 404);
      }),
      patch: vi.fn(async (path: string, body: { active: boolean }) => {
        patches.push({ path, body });
        return patchReply(path, body);
      }),
    },
  };
});

const { ApiError } = await import('@/api/client');
const { RewardsDialog } = await import('./RewardsDialog');

function view() {
  const onSaved = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <RewardsDialog open onClose={() => undefined} onSaved={onSaved} />
    </QueryClientProvider>,
  );
  return { onSaved };
}

beforeEach(() => {
  patches.length = 0;
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

afterEach(cleanup);

describe('RewardsDialog open/close switch', () => {
  it('shows one switch per reward with its current state', async () => {
    view();
    const on = await screen.findByRole('switch', { name: 'เปิดให้แลก ส่วนลด 10%' });
    const off = screen.getByRole('switch', { name: 'เปิดให้แลก เครื่องดื่ม 1 แก้ว' });
    expect(on.getAttribute('aria-checked')).toBe('true');
    expect(off.getAttribute('aria-checked')).toBe('false');
  });

  it('closes a reward with one click and reports it', async () => {
    const { onSaved } = view();
    fireEvent.click(await screen.findByRole('switch', { name: 'เปิดให้แลก ส่วนลด 10%' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('ปิดแลก ส่วนลด 10% แล้ว'));
    expect(patches).toEqual([{ path: '/admin/rewards/1', body: { active: false } }]);
    expect(screen.getByRole('switch', { name: 'เปิดให้แลก ส่วนลด 10%' }).getAttribute('aria-checked')).toBe('false');
  });

  it('opens a closed reward with one click', async () => {
    const { onSaved } = view();
    fireEvent.click(await screen.findByRole('switch', { name: 'เปิดให้แลก เครื่องดื่ม 1 แก้ว' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('เปิดแลก เครื่องดื่ม 1 แก้ว แล้ว'));
    expect(patches).toEqual([{ path: '/admin/rewards/2', body: { active: true } }]);
  });

  it('puts the switch back and says why when saving fails', async () => {
    patchReply = async () => {
      throw new ApiError('REWARD_NOT_FOUND', 404);
    };
    const { onSaved } = view();
    const sw = await screen.findByRole('switch', { name: 'เปิดให้แลก ส่วนลด 10%' });
    fireEvent.click(sw);
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'ส่วนลด 10%: ไม่พบของรางวัลนี้');
    expect(screen.getByRole('switch', { name: 'เปิดให้แลก ส่วนลด 10%' }).getAttribute('aria-checked')).toBe('true');
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('gives every staff account the add and edit buttons', async () => {
    view();
    const sw = await screen.findByRole('switch', { name: 'เปิดให้แลก ส่วนลด 10%' });
    expect(sw).toHaveProperty('disabled', false);
    expect(screen.getByRole('button', { name: 'แก้ไข ส่วนลด 10%' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '+ เพิ่มของรางวัล' })).toBeTruthy();
  });
});
