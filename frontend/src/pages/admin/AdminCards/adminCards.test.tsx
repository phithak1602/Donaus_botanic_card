import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminSeason, StaffMe } from '@bcq/shared';

type Reply = (method: string, path: string, body?: unknown) => Promise<unknown> | undefined;

const calls: { method: string; path: string; body?: unknown }[] = [];
let intercept: Reply = () => undefined;
const staff: StaffMe = { id: 2, username: 'garden', display_name: 'สมศรี', role: 'staff' };

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  const send = async (method: string, path: string, body?: unknown) => {
    if (method !== 'GET') calls.push({ method, path, body });
    const own = intercept(method, path, body);
    if (own) return own;
    if (path === '/admin/me') return staff;
    const { resolveFixture } = await import('@/api/fixtures');
    return resolveFixture(method, path, body);
  };
  return {
    ...real,
    api: {
      ...real.api,
      get: (path: string) => send('GET', path),
      post: (path: string, body?: unknown) => send('POST', path, body),
      put: (path: string, body?: unknown) => send('PUT', path, body),
      patch: (path: string, body?: unknown) => send('PATCH', path, body),
      del: (path: string) => send('DELETE', path),
      upload: (path: string, form: FormData) => send('POST', path, form),
    },
  };
});

const { ApiError } = await import('@/api/client');
const { resolveFixture } = await import('@/api/fixtures');
const { ADMIN_CARDS_KEY, ADMIN_SEASONS_KEY } = await import('@/api/adminCards');
const { default: AdminCards } = await import('./index');
const { default: AdminCardEdit } = await import('../AdminCardEdit');
const { markTourSeen } = await import('@/components/GuideTour');
const { adminTourKey } = await import('../_shared/AdminTour');

function Where() {
  const at = useLocation();
  return <output data-testid="at">{at.pathname + at.search}</output>;
}

let client: QueryClient;
const failAgain = async (path: string, queryKey: readonly unknown[]) => {
  intercept = (_method, asked) => (asked === path ? Promise.reject(new ApiError('OFFLINE', 0)) : undefined);
  await act(async () => {
    await client.refetchQueries({ queryKey, exact: true });
    await new Promise((shown) => setTimeout(shown, 20));
  });
};

function view(path = '/admin/cards') {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Where />
        <Routes>
          <Route path="/admin/cards" element={<AdminCards />} />
          <Route path="/admin/cards/:id" element={<AdminCardEdit />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const button = (name: string | RegExp) => screen.findByRole('button', { name });
const at = () => screen.getByTestId('at').textContent;
const readySeason = async (change: Partial<AdminSeason> = {}) => {
  const seasons = (await resolveFixture('GET', '/admin/seasons')) as AdminSeason[];
  return seasons.map((s) =>
    s.status === 'draft' ? { ...s, blockers: [], cards: { ...s.cards, complete: s.cards.total }, ...change } : s,
  );
};
const APPROVAL = /อนุมัติ|ส่งตรวจ|ส่งให้ผู้ตรวจ|นักพฤกษศาสตร์|ส่งกลับแก้/;

beforeEach(() => {
  calls.length = 0;
  intercept = () => undefined;
  markTourSeen(adminTourKey(staff.id));
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

afterEach(cleanup);

describe('cards and seasons page', () => {
  it('shows staff the station cards of the newest season, what each still needs, and no approval step', async () => {
    view();
    const table = await screen.findByRole('table', { name: 'การ์ดของแต่ละสถานี' });
    expect(within(table).getAllByRole('row')).toHaveLength(11);
    expect(screen.getByRole('tab', { name: 'การ์ดสถานี 10' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'การ์ดอื่น 16' })).toBeTruthy();
    expect(within(table).getAllByText('รอข้อมูล')).toHaveLength(3);
    expect(within(table).getAllByText('ขาด EN, 中文')).toHaveLength(3);
    expect(await screen.findByLabelText('ชื่อไทย')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(APPROVAL);
  });

  it('keeps publishing locked until every card is complete and lists what is missing', async () => {
    view();
    const publish = (await button('เผยแพร่ฤดูกาล')) as HTMLButtonElement;
    expect(publish.disabled).toBe(true);
    expect(screen.getByText('ข้อมูลครบแล้ว 23 จาก 26 ใบ ครบทุกใบจึงเผยแพร่ได้')).toBeTruthy();
    fireEvent.click(await button('ดูที่ยังขาด'));
    const card = await screen.findByRole('button', { name: /^สถานี 8 .*ไทย ขาด.*EN ขาด.*中文 ขาด/ });
    fireEvent.click(card);
    await waitFor(() => expect(at()).toContain('card=208'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await screen.findByText('กำลังแก้ สถานี 8')).toBeTruthy();
  });

  it('changes the form with the chosen row, keeps unsaved text, and saves only what changed', async () => {
    view();
    const name = (await screen.findByLabelText('ชื่อไทย')) as HTMLInputElement;
    const before = name.value;
    fireEvent.change(name, { target: { value: 'ชื่อใหม่' } });
    fireEvent.click(await button(/^2 /));
    await screen.findByText('กำลังแก้ สถานี 2');
    await waitFor(() => expect((screen.getByLabelText('ชื่อไทย') as HTMLInputElement).value).not.toBe('ชื่อใหม่'));
    fireEvent.click(await button(/^1 .*ยังไม่บันทึก$/));
    await waitFor(() => expect((screen.getByLabelText('ชื่อไทย') as HTMLInputElement).value).toBe('ชื่อใหม่'));
    fireEvent.click(await button('บันทึกการ์ด'));
    expect(await screen.findByText('บันทึกการ์ดแล้ว ข้อมูลครบ')).toBeTruthy();
    expect(calls).toEqual([
      { method: 'PATCH', path: '/admin/card-templates/201', body: { plant: { name_th: 'ชื่อใหม่' } } },
    ]);
    expect(await button(/^1 ชื่อใหม่/)).toBeTruthy();
    expect(before).not.toBe('ชื่อใหม่');
  });

  it('does not send a front fact that is too long or an empty name', async () => {
    view('/admin/cards?card=202');
    fireEvent.change(await screen.findByLabelText('ข้อเท็จจริงหน้าการ์ด (ไม่เกิน 60 ตัวอักษร)'), {
      target: { value: 'ก'.repeat(61) },
    });
    expect(screen.getByRole('alert').textContent).toBe('ตอนนี้ 61 ตัวอักษร ยาวเกิน 60');
    expect(((await button('บันทึกการ์ด')) as HTMLButtonElement).disabled).toBe(true);
  });

  it('names what changes for players before a staff member publishes', async () => {
    const seasons = await readySeason({ start_date: '2099-01-01', end_date: '2099-03-31' });
    intercept = (method, path) => {
      if (method === 'GET' && path === '/admin/seasons') return Promise.resolve(seasons);
      if (method === 'PATCH') return Promise.resolve({ ...seasons[0], status: 'live' });
      return undefined;
    };
    view();
    await waitFor(async () => expect(((await button('เผยแพร่ฤดูกาล')) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(await button('เผยแพร่ฤดูกาล'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('จะได้การ์ดชุดนี้ 26 ใบ');
    expect(dialog.textContent).toContain('ฤดูกาล 1 จะจบทันที');
    expect(dialog.textContent).toContain('ไม่รอถึง 1 ม.ค. 2642');
    expect(dialog.textContent).toContain('เปลี่ยนพืชและเลขการ์ดไม่ได้');
    expect(calls).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'เผยแพร่ฤดูกาล' }));
    expect(await screen.findByText('เผยแพร่ฤดูกาล 2 แล้ว')).toBeTruthy();
    expect(calls).toEqual([{ method: 'PATCH', path: '/admin/seasons/2', body: { status: 'live', end_live: true } }]);
  });

  it('lists the cards when the server refuses to publish', async () => {
    const seasons = await readySeason();
    const card = { id: 208, card_no: 'No.08/10', plant_name_th: 'ใบไม้สีทอง', station_id: 8, missing: ['en.name'] };
    intercept = (method, path) => {
      if (method === 'GET' && path === '/admin/seasons') return Promise.resolve(seasons);
      if (method === 'PATCH')
        return Promise.reject(
          new ApiError('SEASON_NOT_READY', 409, undefined, {
            blockers: ['CARDS_INCOMPLETE', 'STATION_WITHOUT_PLANT'],
            stations: [3],
            cards: [card],
          }),
        );
      return undefined;
    };
    view();
    fireEvent.click(await button('เผยแพร่ฤดูกาล'));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'เผยแพร่ฤดูกาล' }));
    expect(await screen.findByText(/^ยังเผยแพร่ฤดูกาล 2 ไม่ได้$/)).toBeTruthy();
    expect(screen.getByText('ยังไม่มีพืช')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^สถานี 8 ใบไม้สีทอง\s*EN ขาด ชื่อพืช$/ })).toBeTruthy();
  });

  it('lets staff end the live season after a warning', async () => {
    view('/admin/cards?season=1');
    fireEvent.click(await button('จัดการฤดูกาล'));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'ปิดฤดูกาล' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('ผู้เล่นใหม่จะเริ่มเล่นไม่ได้จนกว่าจะเผยแพร่ฤดูกาลอื่น');
    expect(calls).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'เผยแพร่ฤดูกาล' })).toBeNull();
  });

  it('filters the other cards by kind and keeps the filter in the address', async () => {
    view('/admin/cards?tab=other&kind=explorer');
    const table = await screen.findByRole('table', { name: 'การ์ดอื่นของฤดูกาล' });
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    fireEvent.click(screen.getByRole('tab', { name: 'การ์ดสถานี 10' }));
    await waitFor(() => expect(at()).toBe('/admin/cards'));
  });

  it('asks for both dates before it creates a season', async () => {
    view();
    await screen.findByRole('table', { name: 'การ์ดของแต่ละสถานี' });
    fireEvent.click(await button('สร้างฤดูกาล'));
    const dialog = await screen.findByRole('dialog');
    expect((within(dialog).getByLabelText('ชื่อฤดูกาล') as HTMLInputElement).value).toBe('ฤดูกาล 3');
    fireEvent.click(within(dialog).getByRole('button', { name: 'สร้างฤดูกาล' }));
    expect(await within(dialog).findByText('เลือกวันเริ่มและวันจบ')).toBeTruthy();
    expect(calls).toHaveLength(0);
  });

  it('keeps a season being typed when loading the seasons again fails', async () => {
    view();
    await screen.findByRole('table', { name: 'การ์ดของแต่ละสถานี' });
    fireEvent.click(await button('สร้างฤดูกาล'));
    const name = within(await screen.findByRole('dialog')).getByLabelText('ชื่อฤดูกาล');
    fireEvent.change(name, { target: { value: 'ฤดูฝน' } });
    await failAgain('/admin/seasons', ADMIN_SEASONS_KEY);
    expect((within(screen.getByRole('dialog')).getByLabelText('ชื่อฤดูกาล') as HTMLInputElement).value).toBe('ฤดูฝน');
  });

  it('shows the load error with a retry', async () => {
    let broken = true;
    intercept = (_method, path) =>
      path === '/admin/seasons' && broken ? Promise.reject(new ApiError('HTTP_500', 500)) : undefined;
    view();
    const retry = await button('ลองโหลดอีกครั้ง');
    broken = false;
    fireEvent.click(retry);
    expect(await screen.findByRole('table', { name: 'การ์ดของแต่ละสถานี' })).toBeTruthy();
  });
});

describe('card editor', () => {
  it('says so when the card does not exist', async () => {
    view('/admin/cards/9999');
    expect(await screen.findByText('ไม่พบการ์ดนี้')).toBeTruthy();
    cleanup();
    view('/admin/cards/abc');
    expect(await screen.findByText('ไม่พบการ์ดนี้')).toBeTruthy();
  });

  it('has every text field per language and no approval step', async () => {
    view('/admin/cards/208');
    expect(await screen.findByRole('tab', { name: /^English \d+$/ })).toBeTruthy();
    expect(screen.getByLabelText('วงศ์')).toBeTruthy();
    expect(screen.getByLabelText('ข้อเท็จจริงหน้าสถานี 3')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(APPROVAL);
    expect(screen.getByRole('link', { name: 'กลับไปการ์ดและฤดูกาล' }).getAttribute('href')).toBe(
      '/admin/cards?season=2&card=208',
    );
  });

  it('keeps what was typed when loading the card again fails', async () => {
    view('/admin/cards/210?tab=en');
    fireEvent.change(await screen.findByLabelText('จุดที่พบในสวน'), { target: { value: 'Lotus house' } });
    await failAgain('/admin/card-templates/210', [...ADMIN_CARDS_KEY, 210]);
    expect((screen.getByLabelText('จุดที่พบในสวน') as HTMLInputElement).value).toBe('Lotus house');
  });

  it('keeps names typed while the picture of a game item is uploading, and puts it on the right item', async () => {
    let arrive: (reply: { url: string }) => void = () => undefined;
    intercept = (_method, path) =>
      path.includes('/images?slot=item') ? new Promise((resolve) => (arrive = resolve)) : undefined;
    view('/admin/cards/204');
    const add = await button('เพิ่มรายการ');
    const names = () => screen.queryAllByLabelText('ชื่อ ไทย') as HTMLInputElement[];
    const before = names().length;
    fireEvent.click(add);
    await waitFor(() => expect(names()).toHaveLength(before + 1));
    fireEvent.change(names()[before], { target: { value: 'ตะไคร้' } });
    const pick = await button('ภาพของตะไคร้');
    fireEvent.change(pick.nextElementSibling as HTMLInputElement, {
      target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
    });
    await waitFor(() => expect((pick as HTMLButtonElement).disabled).toBe(true));
    fireEvent.change(names()[before], { target: { value: 'ตะไคร้หอม' } });
    await act(async () => arrive({ url: '/uploads/cards/item.webp' }));
    const now = await button('ภาพของตะไคร้หอม');
    await waitFor(() => expect(now.querySelector('img')?.getAttribute('src')).toBe('/uploads/cards/item.webp'));
    expect(names()[before].value).toBe('ตะไคร้หอม');
  });

  it('saves an unfinished card', async () => {
    view('/admin/cards/210?tab=en');
    fireEvent.change(await screen.findByLabelText('จุดที่พบในสวน'), { target: { value: 'Lotus house' } });
    fireEvent.click(await button('บันทึกการ์ด'));
    expect(await screen.findByText('บันทึกการ์ดแล้ว')).toBeTruthy();
    expect(calls[0]).toMatchObject({
      method: 'PATCH',
      path: '/admin/card-templates/210',
      body: { plant: { location_en: 'Lotus house' } },
    });
  });
});
