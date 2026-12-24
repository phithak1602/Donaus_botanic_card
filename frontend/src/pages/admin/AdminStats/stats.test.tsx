import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { zonedDate, type AdminStats as Stats, type AdminStatsStation } from '@bcq/shared';
import { R } from '@/app/paths';

const gets: string[] = [];
let answer: (path: string) => Stats | Error;

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        if (path === '/admin/me') return { id: 3, username: 'mali', display_name: 'มะลิ', role: 'staff' };
        if (path === '/admin/review/counts') return { plays: 0, names: 0 };
        if (path.startsWith('/admin/stats')) {
          gets.push(path);
          const a = answer(path);
          if (a instanceof Error) throw a;
          return a;
        }
        throw new real.ApiError('NOT_FOUND', 404);
      }),
    },
  };
});

const { ApiError } = await import('@/api/client');
const { default: AdminStats } = await import('./index');

const station = (id: number, over: Partial<AdminStatsStation> = {}): AdminStatsStation => ({
  id,
  name: `โรงเรือน ${id}`,
  game: 'pitcher',
  players: 0,
  now: 0,
  avg_step: 7.8,
  plays: 0,
  fallback_pct: 0,
  busy: false,
  camera: false,
  ...over,
});

const stats = (over: Partial<Stats> = {}): Stats => ({
  from: '2026-12-15',
  to: '2026-12-16',
  generated_at: '2026-12-21T04:22:00.000Z',
  season_start: '2026-12-01',
  played_days: ['2026-12-15', '2026-12-16'],
  days: [
    { date: '2026-12-15', players: 2 },
    { date: '2026-12-16', players: 9 },
  ],
  hours: [{ hour: 10, runs: 12 }],
  stations: [station(1, { players: 24 }), station(2, { players: 12 })],
  ...over,
});

function Address() {
  return <output data-testid="address">{useLocation().search}</output>;
}

function view(address = '/admin/stats?from=2026-12-15&to=2026-12-16') {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[address]}>
        <AdminStats />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  gets.length = 0;
  answer = () => stats();
});
afterEach(cleanup);

describe('AdminStats', () => {
  it('opens for staff from its own address and menu entry, with the time of the numbers and the help button', async () => {
    expect(R.AdminStats).toBe('/admin/stats');
    view();
    expect(await screen.findByRole('heading', { level: 1, name: 'สถิติ' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'สถิติ' }).getAttribute('aria-current')).toBe('page');
    expect(await screen.findByText(/อัปเดต 11:22 น\./)).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: 'พาดูวิธีใช้หน้านี้' }).style.visibility).toBe('visible'));
  });

  it('asks for the range in the address and draws players per day and starts per hour', async () => {
    view();
    const days = await screen.findByRole('table', { name: 'ผู้เล่นรายวัน' });
    expect(gets).toEqual(['/admin/stats?from=2026-12-15&to=2026-12-16']);
    expect(within(days).getByRole('row', { name: '16 ธ.ค. 9 คน' })).toBeTruthy();
    const hours = screen.getByRole('table', { name: 'เริ่มเล่นตามชั่วโมง' });
    expect(within(hours).getAllByRole('row')).toHaveLength(9);
    expect(within(hours).getByRole('row', { name: '10.00 น. ทุกวัน 12 คน' })).toBeTruthy();
  });

  it('shows the last 7 days when the address has no range, and puts a chosen range in the address', async () => {
    view('/admin/stats');
    await screen.findByRole('table', { name: 'ผู้เล่นรายวัน' });
    const today = zonedDate(new Date());
    expect(gets[0]).toContain(`to=${today}`);
    fireEvent.click(document.querySelector('[data-tour="dates"] button, button[data-tour="dates"]') as HTMLElement);
    fireEvent.click(await screen.findByRole('button', { name: 'วันนี้' }));
    fireEvent.click(screen.getByRole('button', { name: 'ดูช่วงนี้' }));
    await waitFor(() => expect(gets.at(-1)).toBe(`/admin/stats?from=${today}&to=${today}`));
    expect(screen.getByTestId('address').textContent).toBe(`?from=${today}&to=${today}`);
  });

  it('gives each station its numbers and marks only what is worth a visit', async () => {
    answer = () =>
      stats({
        stations: [
          station(1, { players: 24, now: 27, busy: true }),
          station(8, { players: 18, fallback_pct: 50, camera: true }),
          station(9, { players: 1700, avg_step: 4.2, fallback_pct: 10 }),
          station(10, { avg_step: null }),
        ],
      });
    view();
    const table = await screen.findByRole('table', { name: 'แต่ละสถานี' });
    const cells = (name: RegExp) =>
      within(within(table).getByRole('row', { name }))
        .getAllByRole('cell')
        .map((c) => c.textContent);
    expect(cells(/^1 โรงเรือน 1/)).toEqual(['24 คน', '27 คน ควรไปดู', '7.8', '0%']);
    expect(cells(/^8 โรงเรือน 8/)).toEqual(['18 คน', '0 คน', '7.8', '50% ควรไปดู']);
    expect(cells(/^9 โรงเรือน 9/)).toEqual(['1,700 คน', '0 คน', '4.2 ควรไปดู', '10%']);
    expect(cells(/^10 โรงเรือน 10/)).toEqual(['0 คน', '0 คน', '–', '0%']);
  });

  const RANGE = '/admin/stats?from=2026-12-15&to=2026-12-16';
  const DAY = '/admin/stats?from=2026-12-16&to=2026-12-16';
  const oneDay = () =>
    stats({
      from: '2026-12-16',
      days: [{ date: '2026-12-16', players: 9 }],
      hours: [{ hour: 9, runs: 3 }],
      stations: [station(1, { players: 5 }), station(2, { players: 1 })],
    });
  const pressed = () =>
    within(screen.getByRole('group', { name: 'ดูของวัน' }))
      .getAllByRole('button')
      .filter((b) => b.getAttribute('aria-pressed') === 'true')
      .map((b) => b.textContent);

  it('sums every day of the range until a day is picked, and says so', async () => {
    view();
    await screen.findByRole('table', { name: 'ผู้เล่นรายวัน' });
    expect(pressed()).toEqual(['ทุกวัน']);
    expect(screen.getByRole('columnheader', { name: 'ผู้เล่น (รวม 2 วัน)' })).toBeTruthy();
    expect(screen.getAllByText(/^รวม 2 วัน ตั้งแต่ 15 ธ\.ค\. ถึง 16 ธ\.ค\. 2569/)).toHaveLength(2);
    expect(gets).toEqual([RANGE]);
  });

  it('a picked day drives the hours and the stations, stays in the address, and keeps the daily line', async () => {
    answer = (path) => (path === DAY ? oneDay() : stats());
    view();
    await screen.findByRole('table', { name: 'ผู้เล่นรายวัน' });
    fireEvent.click(screen.getByRole('button', { name: '16 ธ.ค.' }));
    expect(await screen.findByRole('row', { name: '09.00 น. 16 ธ.ค. 3 คน' })).toBeTruthy();
    expect(gets).toEqual([RANGE, DAY]);
    expect(pressed()).toEqual(['16 ธ.ค.']);
    expect(screen.getByTestId('address').textContent).toContain('day=2026-12-16');
    expect(screen.getByRole('columnheader', { name: 'ผู้เล่น (16 ธ.ค.)' })).toBeTruthy();
    expect(screen.getByRole('row', { name: /^1 โรงเรือน 1/ }).textContent).toContain('5 คน');
    expect(screen.getAllByText(/^เฉพาะวันที่ 16 ธ\.ค\. 2569/)).toHaveLength(2);
    const days = screen.getByRole('table', { name: 'ผู้เล่นรายวัน' });
    expect(within(days).getAllByRole('row')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'ทุกวัน' }));
    expect(await screen.findByRole('row', { name: '10.00 น. ทุกวัน 12 คน' })).toBeTruthy();
    expect(screen.getByTestId('address').textContent).not.toContain('day=');
  });

  it('picks a day from the daily line too', async () => {
    answer = (path) => (path === DAY ? oneDay() : stats());
    view();
    const chart = await screen.findByRole('group', { name: /^ผู้เล่นรายวัน/ });
    fireEvent.keyDown(chart, { key: 'End' });
    fireEvent.keyDown(chart, { key: 'Enter' });
    expect(await screen.findByRole('row', { name: '09.00 น. 16 ธ.ค. 3 คน' })).toBeTruthy();
  });

  it('ignores a day outside the range', async () => {
    view(`${RANGE}&day=2026-12-20`);
    await screen.findByRole('table', { name: 'ผู้เล่นรายวัน' });
    expect(gets).toEqual([RANGE]);
    expect(pressed()).toEqual(['ทุกวัน']);
  });

  it('says that nobody played on the picked day and keeps the daily line', async () => {
    answer = (path) => (path === DAY ? { ...oneDay(), hours: [] } : stats());
    view(`${RANGE}&day=2026-12-16`);
    expect(await screen.findByText('ไม่มีผู้เล่นในวันที่ 16 ธ.ค. 2569')).toBeTruthy();
    expect(screen.getByRole('table', { name: 'ผู้เล่นรายวัน' })).toBeTruthy();
  });

  it('a day that fails to load can be loaded again without losing the daily line', async () => {
    answer = (path) => (path === DAY ? new ApiError('INTERNAL', 500) : stats());
    view(`${RANGE}&day=2026-12-16`);
    const retry = await screen.findByRole('button', { name: 'ลองโหลดอีกครั้ง' });
    expect(screen.getByRole('table', { name: 'ผู้เล่นรายวัน' })).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'แต่ละสถานี' })).toBeNull();
    answer = () => oneDay();
    fireEvent.click(retry);
    expect(await screen.findByRole('table', { name: 'แต่ละสถานี' })).toBeTruthy();
  });

  it('offers the days of a long range in a dropdown', async () => {
    view('/admin/stats?from=2026-12-01&to=2026-12-20');
    await screen.findByRole('table', { name: 'ผู้เล่นรายวัน' });
    expect(screen.queryByRole('group', { name: 'ดูของวัน' })).toBeNull();
    fireEvent.click(screen.getByRole('combobox', { name: 'ดูของวัน: ทุกวัน' }));
    fireEvent.click(await screen.findByRole('option', { name: '16 ธ.ค.' }));
    await waitFor(() => expect(gets.at(-1)).toBe(DAY));
  });

  it('a one-day range has no day to pick', async () => {
    answer = () => oneDay();
    view(DAY);
    expect(await screen.findByRole('row', { name: '09.00 น. 16 ธ.ค. 3 คน' })).toBeTruthy();
    expect(screen.queryByText('ดูของวัน')).toBeNull();
    expect(gets).toEqual([DAY]);
  });

  it('a range without players says so and keeps the stations', async () => {
    answer = () => stats({ days: [{ date: '2026-12-15', players: 0 }], hours: [] });
    view();
    expect(await screen.findByText('ไม่มีผู้เล่นในช่วงวันที่นี้')).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'ผู้เล่นรายวัน' })).toBeNull();
    expect(screen.getByRole('table', { name: 'แต่ละสถานี' })).toBeTruthy();
  });

  it('says in plain Thai that loading failed and loads again', async () => {
    answer = () => new ApiError('INTERNAL', 500);
    view();
    expect(await screen.findByText('ระบบขัดข้อง ลองใหม่อีกครั้งในอีกสักครู่')).toBeTruthy();
    expect(screen.queryByText('แต่ละสถานี')).toBeNull();
    answer = () => stats();
    fireEvent.click(screen.getByRole('button', { name: 'ลองโหลดอีกครั้ง' }));
    expect(await screen.findByRole('table', { name: 'แต่ละสถานี' })).toBeTruthy();
  });
});
