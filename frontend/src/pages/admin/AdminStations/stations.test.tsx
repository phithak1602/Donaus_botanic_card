import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminExploreSpot, AdminExploreSpotsResponse, AdminStationRow } from '@bcq/shared';

const calls: { method: string; path: string; body?: unknown }[] = [];
let patchReply: (path: string, body: object) => Promise<unknown> = async () => ({});
let stations: AdminStationRow[] = [];
let spots: AdminExploreSpotsResponse;
let broken = false;
let client: QueryClient;

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        calls.push({ method: 'GET', path });
        if (path === '/admin/me') return { id: 1, username: 'somsri', display_name: 'สมศรี', role: 'staff' };
        if (path === '/admin/stations' && broken) throw new real.ApiError('OFFLINE', 0);
        if (path === '/admin/stations') return stations;
        if (path === '/admin/explore-spots') return spots;
        if (path === '/admin/stations/qr-print') return [];
        throw new Error(`unexpected GET ${path}`);
      }),
      patch: vi.fn(async (path: string, body: object) => {
        calls.push({ method: 'PATCH', path, body });
        return patchReply(path, body);
      }),
    },
  };
});

const { ApiError } = await import('@/api/client');
const { default: AdminStations } = await import('./index');
const { placeState } = await import('./places');

function station(id: number, part: Partial<AdminStationRow> = {}): AdminStationRow {
  return {
    id,
    name: { th: `โรงเรือน${id}`, en: `House ${id}`, zh: null },
    lat: 18.8,
    lng: 98.9,
    game: 'pitcher',
    fallback_game: 'fb_quiz',
    active: true,
    force_fallback: false,
    closed_reason: null,
    plant_change: 'staff',
    checkins_today: 0,
    updated_at: '2026-12-20T03:00:00.000Z',
    active_now: 0,
    camera_pct: null,
    ...part,
  } as AdminStationRow;
}

function spot(id: number, name_th: string, part: Partial<AdminExploreSpot> = {}): AdminExploreSpot {
  return {
    id,
    code: `E${id}`,
    plant: { id: 100 + id, name_th, scientific: 'x' },
    lat: 18.81,
    lng: 98.91,
    radius_m: 30,
    effective_radius_m: 30,
    active: true,
    card: { template_id: id, card_no: `N0${id}`, complete: true, art: null },
    plays_today: 0,
    players_today: 0,
    players_now: 0,
    ...part,
  };
}

function open(path = '/admin/stations') {
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <AdminStations />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const names = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((r) => r.querySelector('td')?.textContent);
const patches = () => calls.filter((c) => c.method === 'PATCH');

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
  calls.length = 0;
  broken = false;
  stations = [station(1), station(2), station(3)];
  spots = { season_id: 1, min_radius_m: 30, players_now: 2, spots: [spot(1, 'หญ้าต้น')], plant_options: [] };
  patchReply = async (path, body) => {
    const id = Number(path.split('/').pop());
    const row = path.includes('explore') ? spots.spots.find((s) => s.id === id) : stations.find((s) => s.id === id);
    Object.assign(row ?? {}, body);
    return { ...row };
  };
});
afterEach(cleanup);

describe('stations tab', () => {
  it('puts the stations with a problem on top and says in words what is wrong', async () => {
    stations = [station(1), station(2, { camera_pct: 34 }), station(3, { closed_reason: 'ซ่อมทางเดิน', active: false })];
    open();
    await screen.findByText('กล้องมีปัญหา 34%');
    expect(screen.getByText('ซ่อมทางเดิน')).toBeTruthy();
    expect(names().map((n) => n?.slice(0, 2))).toEqual(['2 ', '3 ', '1 ', 'แว']);
  });

  it('counts a station without a point on the map as a problem', async () => {
    stations = [station(1), station(2, { lat: null, lng: null })];
    open();
    expect(await screen.findByText('ยังไม่มีพิกัด')).toBeTruthy();
    expect(names()[0]).toContain('2 โรงเรือน2');
  });

  it("shows the station's own game name and the players there now", async () => {
    stations = [station(1, { title: { th: 'หม้อหิว' }, active_now: 4 })];
    open();
    expect(await screen.findByText('หม้อหิว')).toBeTruthy();
    expect(screen.getByText('4 คน')).toBeTruthy();
    expect(screen.getByText('2 คน')).toBeTruthy();
  });

  it('switches a station to its spare game, and rows stay where they are', async () => {
    stations = [station(1), station(2, { camera_pct: 50 }), station(3)];
    patchReply = async (_path, body) => ({ ...stations[1], ...body, camera_pct: null });
    open();
    fireEvent.click(await screen.findByRole('switch', { name: /ใช้เกมสำรองที่.*2/ }));
    await screen.findByText(/ใช้เกมสำรองแทนแล้ว/);
    expect(patches()).toEqual([{ method: 'PATCH', path: '/admin/stations/2', body: { force_fallback: true } }]);
    expect(names()[0]).toContain('2 โรงเรือน2');
  });

  it('puts the switch back and says why when the server refuses', async () => {
    patchReply = async () => {
      throw new ApiError('INTERNAL', 500);
    };
    open();
    const sw = await screen.findByRole('switch', { name: /ใช้เกมสำรองที่.*1/ });
    fireEvent.click(sw);
    await waitFor(() => expect(sw.getAttribute('aria-checked')).toBe('false'));
    expect(screen.queryByText(/ใช้เกมสำรองแทนแล้ว/)).toBeNull();
  });

  it('opens the station page from the edit button, and QR codes load only with the station panel', async () => {
    open();
    const edit = await screen.findByRole('link', { name: /แก้รายละเอียดเกม.*1/ });
    expect(edit.getAttribute('href')).toBe('/admin/stations/station-1');
    expect(calls.some((c) => c.path.includes('qr-print'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /1.*เปิดหรือปิดสถานีและดู QR/ }));
    await waitFor(() => expect(calls.some((c) => c.path.includes('qr-print'))).toBe(true));
  });
});

describe('coordinates tab', () => {
  const field = (name: string) => screen.findByRole('textbox', { name: `พิกัด ${name}` }) as Promise<HTMLInputElement>;
  const save = () => screen.getByRole('button', { name: 'บันทึกพิกัด' }) as HTMLButtonElement;

  it('lists the places without a point first and keeps that order while typing', async () => {
    stations = [station(1), station(2, { lat: null, lng: null })];
    open('/admin/stations?tab=geo');
    const f = await field('2 โรงเรือน2');
    expect(names()).toEqual(['2 โรงเรือน2', 'หญ้าต้น', '1 โรงเรือน1']);
    fireEvent.change(f, { target: { value: '18.8874, 98.8629' } });
    expect(names()[0]).toBe('2 โรงเรือน2');
  });

  it('saves one pasted Google Maps line and sends only the changed places', async () => {
    open('/admin/stations?tab=geo');
    const f = await field('2 โรงเรือน2');
    expect(save().disabled).toBe(true);
    fireEvent.change(f, { target: { value: '(18.8874,98.8629)' } });
    fireEvent.blur(f);
    expect(f.value).toBe('18.8874, 98.8629');
    fireEvent.click(save());
    await screen.findByText('บันทึกพิกัดแล้ว 1 จุด');
    expect(patches()).toEqual([{ method: 'PATCH', path: '/admin/stations/2', body: { lat: 18.8874, lng: 98.8629 } }]);
    expect(save().disabled).toBe(true);
  });

  it('says when the two numbers are the wrong way round and does not save', async () => {
    open('/admin/stations?tab=geo');
    const f = await field('1 โรงเรือน1');
    fireEvent.change(f, { target: { value: '98.8629, 18.8874' } });
    expect(screen.getByText('สลับเลขสองตัวกัน')).toBeTruthy();
    fireEvent.click(save());
    await screen.findByText(/ยังบันทึกไม่ได้/);
    expect(patches()).toEqual([]);
    expect(document.activeElement).toBe(f);
  });

  it('saves the warning radius of an outdoor spot and refuses one outside 5 to 1000 metres', async () => {
    open('/admin/stations?tab=geo');
    const r = (await screen.findByRole('textbox', { name: 'รัศมีเตือน หญ้าต้น' })) as HTMLInputElement;
    fireEvent.change(r, { target: { value: '3' } });
    expect(screen.getByText('ใส่ 5 ถึง 1000 เมตร')).toBeTruthy();
    fireEvent.change(r, { target: { value: '45' } });
    fireEvent.click(save());
    await screen.findByText('บันทึกพิกัดแล้ว 1 จุด');
    expect(patches()).toEqual([{ method: 'PATCH', path: '/admin/explore-spots/1', body: { radius_m: 45 } }]);
  });

  it('keeps what was typed when one place cannot be saved, and saves the others', async () => {
    const ok = patchReply;
    patchReply = async (path, body) => {
      if (path.endsWith('/stations/1')) throw new ApiError('INTERNAL', 500);
      return ok(path, body);
    };
    open('/admin/stations?tab=geo');
    const one = await field('1 โรงเรือน1');
    fireEvent.change(one, { target: { value: '18.1, 98.1' } });
    fireEvent.change(await field('2 โรงเรือน2'), { target: { value: '18.2, 98.2' } });
    fireEvent.click(save());
    await screen.findByText(/บันทึกไม่สำเร็จ 1 จุด/);
    expect(one.value).toBe('18.1, 98.1');
    expect(save().disabled).toBe(false);
  });

  it('keeps the table and the typed points when loading the stations again fails', async () => {
    open('/admin/stations?tab=geo');
    fireEvent.change(await field('1 โรงเรือน1'), { target: { value: '18.1, 98.1' } });
    broken = true;
    await act(async () => {
      await client.refetchQueries({ queryKey: ['admin', 'stations'], exact: true });
      await new Promise((shown) => setTimeout(shown, 20));
    });
    expect((await field('1 โรงเรือน1')).value).toBe('18.1, 98.1');
    expect(screen.queryByRole('button', { name: 'ลองโหลดอีกครั้ง' })).toBeNull();
  });

  it('warns before the page is closed while typed points are not saved, on either tab', async () => {
    const leaving = () => {
      const e = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    };
    open('/admin/stations?tab=geo');
    const f = await field('1 โรงเรือน1');
    const before = f.value;
    expect(leaving()).toBe(false);
    fireEvent.change(f, { target: { value: '18.1, 98.1' } });
    expect(leaving()).toBe(true);
    fireEvent.click(screen.getByRole('tab', { name: /^สถานี/ }));
    expect(leaving()).toBe(true);
    fireEvent.click(screen.getByRole('tab', { name: /^พิกัด/ }));
    fireEvent.change(await field('1 โรงเรือน1'), { target: { value: before } });
    expect(leaving()).toBe(false);
  });

  it('keeps typed points while the other tab is open', async () => {
    open('/admin/stations?tab=geo');
    fireEvent.change(await field('1 โรงเรือน1'), { target: { value: '18.1, 98.1' } });
    fireEvent.click(screen.getByRole('tab', { name: /^สถานี/ }));
    fireEvent.click(await screen.findByRole('tab', { name: /^พิกัด/ }));
    expect((await field('1 โรงเรือน1')).value).toBe('18.1, 98.1');
  });
});

describe('placeState', () => {
  const place = {
    key: 'station-1',
    id: 1,
    kind: 'station' as const,
    name: '1',
    point: { lat: 1, lng: 2 },
    radius: null,
  };

  it('removes the point when the field is emptied', () => {
    expect(placeState(place, { text: ' ' }).patch).toEqual({ lat: null, lng: null });
  });

  it('leaves a stored point alone while nobody edits it, even one outside the usual area', () => {
    expect(placeState(place)).toMatchObject({ badPoint: false, patch: null });
  });
});
