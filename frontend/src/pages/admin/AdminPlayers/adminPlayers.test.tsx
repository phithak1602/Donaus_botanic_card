import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminPlayerListRow, AdminPlayersPage, AdminPlayersSummary } from '@bcq/shared';

type Reply = (path: string, body?: unknown) => unknown;

let getList: Reply;
let getPins: Reply;
let onPost: Reply;
const gets: string[] = [];
const posts: { path: string; body: unknown }[] = [];

const summary: AdminPlayersSummary = {
  total: 240,
  new_today: 9,
  new_yesterday: 4,
  under15: 0,
  gp_unused: 346_560,
  temp_codes: 0,
};

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        gets.push(path);
        if (path === '/admin/me') return { id: 1, username: 'counter', display_name: 'เคาน์เตอร์', role: 'staff' };
        if (path === '/admin/review/counts') return { plays: 0, names: 0 };
        if (path === '/admin/players/summary') return summary;
        if (path.startsWith('/admin/phone-pins')) return getPins(path);
        return getList(path);
      }),
      post: vi.fn(async (path: string, body: unknown) => {
        posts.push({ path, body });
        return onPost(path, body);
      }),
    },
  };
});

const { ApiError } = await import('@/api/client');
const { default: AdminPlayers } = await import('./index');

const row = (id: number, nickname: string, extra: Partial<AdminPlayerListRow> = {}): AdminPlayerListRow => ({
  id,
  nickname,
  nickname_status: 'ok',
  phone_masked: `08x-xxx-${String(id).padStart(4, '0')}`,
  age_group: 'adult',
  created_at: '2026-11-02T03:00:00.000Z',
  runs: 1,
  gp: 1200,
  last_play_at: '2026-12-20T11:00:00.000Z',
  phone_players: 1,
  ...extra,
});

const pageOf = (rows: AdminPlayerListRow[], extra: Partial<AdminPlayersPage> = {}): AdminPlayersPage => ({
  scope: 'today',
  q: '',
  page: 1,
  per_page: 20,
  total: rows.length,
  gp_adjust_max: 5000,
  rows,
  ...extra,
});

const three = [row(2, 'น้ำฝน'), row(4, 'ภูผา', { gp: 1020 }), row(8, 'ไออุ่น', { gp: 250 })];

function Where() {
  const { search } = useLocation();
  return <output data-testid="where">{decodeURIComponent(search)}</output>;
}

function view(at = '/admin/pins') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[at]}>
        <AdminPlayers />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const dialog = async () => {
  await waitFor(() => expect(document.querySelector('dialog.admin-dialog[open]')).not.toBeNull());
  return within(document.querySelector('dialog.admin-dialog[open]') as HTMLDialogElement);
};
const where = () => screen.getByTestId('where').textContent;
const choose = async (name: string, item: string) => {
  fireEvent.click(await screen.findByRole('button', { name: `จัดการ ${name}` }));
  fireEvent.click(await screen.findByRole('menuitem', { name: item }));
  return dialog();
};

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
  window.localStorage.clear();
  gets.length = 0;
  posts.length = 0;
  getList = () => pageOf(three);
  getPins = () => {
    throw new ApiError('NOT_FOUND', 404);
  };
  onPost = () => ({ ok: true });
});
afterEach(cleanup);

describe('AdminPlayers list', () => {
  it('opens on the players of today, with a masked phone, the last play, GP and the numbers on top', async () => {
    getList = () => pageOf([row(1, 'ใบเตย', { age_group: 'under15', gp: 2200 }), row(9, 'บัว', { last_play_at: null })]);
    view();
    const cells = await screen.findAllByRole('cell');
    expect(gets).toContain('/admin/players?scope=today&page=1');
    expect(cells.map((c) => c.textContent)).toEqual([
      '',
      'ใบเตยเด็กต่ำกว่า 15 ปี 08x-xxx-0001',
      '20 ธ.ค. 2569 18:00 น.',
      '2,200',
      '',
      '',
      'บัวผู้ใหญ่ 08x-xxx-0009',
      'ยังไม่เคยเล่น',
      '1,200',
      '',
    ]);
    const strip = await screen.findByRole('region', { name: 'ตัวเลขสำคัญ' });
    for (const text of ['240', '9 คน', 'เมื่อวาน 4 คน', '346,560 GP', 'เฉลี่ยคนละ 1,444 GP', 'รหัสมีอายุ 15 นาที'])
      expect(within(strip).getByText(text)).toBeTruthy();
  });

  it('keeps the tab, the page and the search in the address and asks the server with them', async () => {
    getList = (path) => pageOf(three, { total: 471, page: Number(/page=(\d+)/.exec(path)?.[1]) });
    view();
    fireEvent.click(await screen.findByRole('tab', { name: 'ทั้งหมด' }));
    fireEvent.click(await screen.findByRole('button', { name: 'หน้า 2' }));
    await waitFor(() => expect(gets).toContain('/admin/players?scope=all&page=2'));
    expect(where()).toBe('?tab=all&page=2');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: ' ภูผา ' } });
    await waitFor(() => expect(gets.map(decodeURIComponent)).toContain('/admin/players?scope=all&q=ภูผา&page=1'));
    expect(where()).toBe('?tab=all&q=ภูผา');
  });

  it('shows a skeleton while loading, and a retry in plain Thai when loading fails', async () => {
    let fail = true;
    getList = () => {
      if (fail) throw new ApiError('INTERNAL', 500);
      return pageOf(three);
    };
    view();
    expect(screen.queryAllByRole('cell')).toEqual([]);
    const retry = await screen.findByRole('button', { name: 'ลองโหลดอีกครั้ง' });
    expect(screen.getByText(/ระบบขัดข้อง/)).toBeTruthy();
    fail = false;
    fireEvent.click(retry);
    expect(await screen.findByText('น้ำฝน')).toBeTruthy();
  });

  it('an empty search of today offers the same search among everyone', async () => {
    getList = (path) => (path.includes('scope=all') ? pageOf(three) : pageOf([], { q: 'ภูผา' }));
    view('/admin/pins?q=ภูผา');
    fireEvent.click(await screen.findByRole('button', { name: 'ค้นในทั้งหมด' }));
    expect(await screen.findByText('ภูผา')).toBeTruthy();
    expect(where()).toBe('?q=ภูผา&tab=all');
  });

  it('a day without players says so and does not offer a search', async () => {
    getList = () => pageOf([]);
    view();
    expect(await screen.findByText('วันนี้ยังไม่มีคนเล่น')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'ค้นในทั้งหมด' })).toBeNull();
  });

  it('goes back to the last page when the page in the address no longer exists', async () => {
    getList = (path) => (path.includes('page=9') ? pageOf([], { total: 21, page: 9 }) : pageOf(three, { total: 21 }));
    view('/admin/pins?tab=all&page=9');
    expect(await screen.findByText('ภูผา')).toBeTruthy();
    expect(where()).toBe('?tab=all&page=2');
  });

  it('a phone that has only a PIN left can be cleared so the owner can sign up again', async () => {
    getList = () => pageOf([], { scope: 'all', q: '0812349999' });
    getPins = () => ({ phone_masked: '08x-xxx-9999', pin: 'set', locked_until: null, players: [] });
    onPost = () => ({ temp_code: null, expires_at: null, cleared: true });
    view('/admin/pins?tab=all&q=0812349999');
    fireEvent.click(await screen.findByRole('button', { name: 'ล้าง PIN' }));
    fireEvent.click((await dialog()).getByRole('button', { name: 'ล้าง PIN' }));
    await waitFor(() => expect(posts).toEqual([{ path: '/admin/phone-pins/reset', body: { phone: '0812349999' } }]));
    expect(await screen.findByText('ล้าง PIN แล้ว เจ้าของเบอร์สมัครใหม่ได้')).toBeTruthy();
  });
});

describe('AdminPlayers temporary code', () => {
  it('explains the code first, then shows it once with the time it ends', async () => {
    onPost = () => ({ temp_code: '730591', expires_at: '2026-12-16T08:15:00.000Z' });
    view();
    const d = await choose('น้ำฝน', 'ออกรหัสชั่วคราว');
    expect(d.getByText('น้ำฝน เบอร์ 08x-xxx-0002')).toBeTruthy();
    expect(d.getByText(/รหัสมีอายุ 15 นาที/)).toBeTruthy();
    expect(d.queryByText(/ใช้เบอร์นี้ร่วมกัน/)).toBeNull();
    fireEvent.click(d.getByRole('button', { name: 'ออกรหัส' }));
    expect(await d.findByText('730591')).toBeTruthy();
    expect(d.getByText('ใช้ได้ถึง 15:15 น.')).toBeTruthy();
    expect(posts).toEqual([{ path: '/admin/players/2/temp-pin', body: undefined }]);
    fireEvent.click(d.getByRole('button', { name: 'เสร็จแล้ว' }));
    expect(screen.queryByText('730591')).toBeNull();
  });

  it('warns when other players share the phone', async () => {
    getList = () => pageOf([row(2, 'น้ำฝน', { phone_players: 3 })]);
    view();
    const d = await choose('น้ำฝน', 'ออกรหัสชั่วคราว');
    expect(d.getByText(/มีผู้เล่น 3 คนใช้เบอร์นี้ร่วมกัน/)).toBeTruthy();
  });

  it('stays open and says what went wrong when no code came back', async () => {
    onPost = () => {
      throw new ApiError('PLAYER_NOT_FOUND', 404);
    };
    view();
    const d = await choose('น้ำฝน', 'ออกรหัสชั่วคราว');
    fireEvent.click(d.getByRole('button', { name: 'ออกรหัส' }));
    expect(await d.findByText('ไม่พบผู้เล่นนี้ อาจถูกลบไปแล้ว โหลดหน้านี้ใหม่')).toBeTruthy();
  });
});

describe('AdminPlayers GP', () => {
  it('takes points away with a reason and tells the new balance', async () => {
    onPost = () => ({ player: row(4, 'ภูผา', { gp: 520 }), ledger_id: 1 });
    view();
    const d = await choose('ภูผา', 'ปรับแต้ม GP');
    expect(d.getByText('1,020 GP')).toBeTruthy();
    fireEvent.click(d.getByRole('button', { name: 'ลดแต้ม' }));
    fireEvent.change(d.getByLabelText(/จำนวน GP/), { target: { value: '500' } });
    fireEvent.change(d.getByLabelText(/เหตุผล/), { target: { value: 'ให้เกิน' } });
    fireEvent.click(d.getByRole('button', { name: 'บันทึกการปรับแต้ม' }));
    await waitFor(() =>
      expect(posts).toEqual([{ path: '/admin/players/4/gp-adjust', body: { delta: -500, reason: 'ให้เกิน' } }]),
    );
    expect(await screen.findByText('ปรับแต้มของภูผาแล้ว ตอนนี้มี 520 GP')).toBeTruthy();
  });

  it.each([
    ['', 'ให้เกิน', 'ใส่จำนวน GP'],
    ['0', 'ให้เกิน', 'ใส่จำนวน GP'],
    ['10', 'ก', 'ใส่เหตุผลอย่างน้อย 3 ตัวอักษร'],
  ])('does not send %s GP with the reason "%s"', async (amount, reason, message) => {
    view();
    const d = await choose('ภูผา', 'ปรับแต้ม GP');
    fireEvent.change(d.getByLabelText(/จำนวน GP/), { target: { value: amount } });
    fireEvent.change(d.getByLabelText(/เหตุผล/), { target: { value: reason } });
    fireEvent.click(d.getByRole('button', { name: 'บันทึกการปรับแต้ม' }));
    expect(d.getByText(message)).toBeTruthy();
    expect(posts).toEqual([]);
  });

  it('stops the amount at the most that can be added in one go', async () => {
    view();
    const d = await choose('ภูผา', 'ปรับแต้ม GP');
    const amount = d.getByLabelText(/จำนวน GP/) as HTMLInputElement;
    fireEvent.change(amount, { target: { value: '50000' } });
    expect(amount.value).toBe('5000');
    fireEvent.change(amount, { target: { value: '4999' } });
    expect(amount.value).toBe('4999');
  });

  it('stops the amount at what the player has when taking points away', async () => {
    view();
    const d = await choose('ไออุ่น', 'ปรับแต้ม GP');
    fireEvent.click(d.getByRole('button', { name: 'ลดแต้ม' }));
    expect(d.getByLabelText('จำนวน GP (ไม่เกิน 250 ที่มีอยู่)')).toBeTruthy();
    const amount = d.getByLabelText(/จำนวน GP/) as HTMLInputElement;
    fireEvent.change(amount, { target: { value: '251' } });
    expect(amount.value).toBe('250');
  });

  it('cuts an amount typed for adding down when switching to taking points away', async () => {
    view();
    const d = await choose('ไออุ่น', 'ปรับแต้ม GP');
    const amount = d.getByLabelText(/จำนวน GP/) as HTMLInputElement;
    fireEvent.change(amount, { target: { value: '3000' } });
    fireEvent.click(d.getByRole('button', { name: 'ลดแต้ม' }));
    expect(amount.value).toBe('250');
    fireEvent.click(d.getByRole('button', { name: 'เพิ่มแต้ม' }));
    expect(d.getByLabelText('จำนวน GP (ไม่เกิน 5,000 ต่อครั้ง)')).toBeTruthy();
  });
});

describe('AdminPlayers delete', () => {
  const pick = async (...names: string[]) => {
    for (const name of names) fireEvent.click(await screen.findByRole('checkbox', { name: `เลือก ${name}` }));
  };

  it('names who is deleted and what is lost, and sends the reason', async () => {
    onPost = () => ({ ok: true, deleted: 2 });
    view();
    await pick('น้ำฝน', 'ไออุ่น');
    expect(screen.getByText('เลือก 2 คน')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ลบผู้เล่น' }));
    const d = await dialog();
    expect(d.getByRole('heading', { name: 'ลบผู้เล่น 2 คน' })).toBeTruthy();
    expect(d.getByText('น้ำฝน และไออุ่น')).toBeTruthy();
    expect(d.getByText(/GP 1,450 แต้มที่เหลือไม่ได้อีก/).textContent).toMatch(/ไม่ได้อีก และกู้คืนไม่ได้$/);
    const go = d.getByRole('button', { name: 'ลบ 2 คน' });
    fireEvent.click(go);
    expect(d.getByText('ใส่เหตุผลอย่างน้อย 3 ตัวอักษร')).toBeTruthy();
    expect(posts).toEqual([]);
    fireEvent.change(d.getByLabelText(/เหตุผล/), { target: { value: 'ผู้ปกครองขอลบ' } });
    fireEvent.click(go);
    await waitFor(() =>
      expect(posts).toEqual([{ path: '/admin/players/delete', body: { ids: [2, 8], reason: 'ผู้ปกครองขอลบ' } }]),
    );
    expect(await screen.findByText('ลบผู้เล่น 2 คนแล้ว')).toBeTruthy();
    expect(screen.queryByText('เลือก 2 คน')).toBeNull();
  });

  it('picks the whole page at once, and lets go when the tab changes', async () => {
    view();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'เลือกทั้งหน้า' }));
    expect(screen.getByText('เลือก 3 คน')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ยกเลิกการเลือก' }));
    expect(screen.queryByText('เลือก 3 คน')).toBeNull();
    await pick('ภูผา');
    fireEvent.click(screen.getByRole('tab', { name: 'ทั้งหมด' }));
    expect(await screen.findByRole('checkbox', { name: 'เลือก ภูผา', checked: false })).toBeTruthy();
    expect(screen.queryByText('เลือก 1 คน')).toBeNull();
  });

  it('says nothing was deleted when one of them was already gone', async () => {
    onPost = () => {
      throw new ApiError('PLAYER_NOT_FOUND', 404);
    };
    view();
    await pick('ภูผา');
    fireEvent.click(screen.getByRole('button', { name: 'ลบผู้เล่น' }));
    const d = await dialog();
    fireEvent.change(d.getByLabelText(/เหตุผล/), { target: { value: 'ขอลบ' } });
    fireEvent.click(d.getByRole('button', { name: 'ลบ 1 คน' }));
    expect(await d.findByText(/ยังไม่ได้ลบใคร/)).toBeTruthy();
  });
});
