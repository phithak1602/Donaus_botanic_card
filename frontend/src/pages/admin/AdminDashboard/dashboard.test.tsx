import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminDashboard, AdminTodayPlayers } from '@bcq/shared';

const gets: string[] = [];
let dash: AdminDashboard;
const pages: Record<string, AdminTodayPlayers> = {};

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        gets.push(path);
        if (path === '/admin/me') return { id: 7, username: 'somying', display_name: 'สมหญิง ใจดี', role: 'admin' };
        if (path === '/admin/dashboard') return dash;
        if (path === '/admin/review/counts') return { plays: 2, names: 1 };
        if (path.startsWith('/admin/today-players')) return pages[path] ?? { rows: [], next: null };
        throw new real.ApiError('NOT_FOUND', 404);
      }),
    },
  };
});

const { markTourSeen } = await import('@/components/GuideTour');
const { adminTourKey } = await import('../_shared/AdminTour');
const { default: AdminDashboardPage } = await import('./index');

function baseDash(): AdminDashboard {
  return {
    date: '2026-12-18',
    generated_at: '2026-12-18T07:35:00.000Z',
    players: { total: 412, solo: 200, team: 112, school: 100 },
    sales: null,
    discounts: { baht: 6940, gp: 347000, count: 130 },
    completion: { runs: 412, completed: 260, pct: 63, avg_minutes: 82 },
    stations: [],
    busy_players: 25,
    bar_max_players: 40,
    alerts: { camera: [], review_plays: 0, reported_names: 0, refund_candidates: null, pending_orders: null },
    shops: [],
    today: {
      started: 412,
      playing: 96,
      completed: 260,
      stopped: 56,
      score_total: 1248000,
      reviews: 120,
      avg_stars: 4.6,
    },
    hourly: [
      { hour: 9, n: 20 },
      { hour: 10, n: 96 },
      { hour: 11, n: 88 },
    ],
  };
}

const row = (run_id: number, nickname: string, status: 'playing' | 'completed' | 'stopped') => ({
  run_id,
  nickname,
  group_name: run_id === 30 ? 'ทีมใบไม้' : null,
  started_at: '2026-12-18T03:00:00.000Z',
  stations: status === 'completed' ? 10 : 4,
  score: 9850,
  status,
});

function view() {
  markTourSeen(adminTourKey(7));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/admin']}>
        <AdminDashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  gets.length = 0;
  dash = baseDash();
  for (const k of Object.keys(pages)) delete pages[k];
});
afterEach(cleanup);

describe('AdminDashboard', () => {
  it('shows today in numbers under one page title, without a greeting', async () => {
    view();
    await screen.findByText('กำลังเล่นอยู่ 96 คน');
    expect(screen.getByRole('heading', { level: 1, name: 'ภาพรวมวันนี้' })).toBeTruthy();
    expect(screen.queryByText(/สวัสดี/)).toBeNull();
    const hero = screen.getByRole('region', { name: 'ผู้เล่นวันนี้' });
    expect(within(hero).getByText('412')).toBeTruthy();
    expect(within(hero).getByText('กำลังเล่นอยู่ 96 คน')).toBeTruthy();
    expect(within(hero).getByText('1,248,000')).toBeTruthy();
    expect(within(hero).getByText('4.6 จาก 5')).toBeTruthy();
  });

  it('draws the hourly chart with a table of the same numbers', async () => {
    view();
    const table = await screen.findByRole('table', { name: 'ผู้เริ่มเล่นรายชั่วโมง' });
    expect(within(table).getByText('10:00 น.')).toBeTruthy();
    expect(within(table).getByText('96')).toBeTruthy();
  });

  it('labels each round outcome with its number in the donut legend', async () => {
    view();
    await screen.findByText('เลิกก่อนครบ');
    const donut = screen.getByRole('region', { name: 'รอบเล่นวันนี้' });
    expect(within(donut).getByText('เล่นครบ 10 สถานี')).toBeTruthy();
    expect(within(donut).getByText('260')).toBeTruthy();
    expect(within(donut).getByText('เลิกก่อนครบ')).toBeTruthy();
    expect(within(donut).getByText('56')).toBeTruthy();
  });

  it('lists today players and loads the next page from the last run id', async () => {
    pages['/admin/today-players?limit=20'] = {
      rows: [row(31, 'ฟ้าใส', 'playing'), row(30, 'ต้นกล้า', 'completed')],
      next: 30,
    };
    pages['/admin/today-players?limit=20&before=30'] = { rows: [row(12, 'มะปราง', 'stopped')], next: null };
    view();
    const list = await screen.findByRole('region', { name: 'ผู้เล่นวันนี้ทั้งหมด' });
    expect(await within(list).findByText('ฟ้าใส')).toBeTruthy();
    expect(within(list).getByText('ทีมใบไม้')).toBeTruthy();
    expect(within(list).getByText('10/10')).toBeTruthy();
    fireEvent.click(within(list).getByRole('button', { name: 'แสดงเพิ่ม' }));
    expect(await within(list).findByText('มะปราง')).toBeTruthy();
    expect(gets).toContain('/admin/today-players?limit=20&before=30');
    expect(within(list).queryByRole('button', { name: 'แสดงเพิ่ม' })).toBeNull();
  });

  it('a day with no players says so instead of an empty chart', async () => {
    dash = {
      ...baseDash(),
      today: { started: 0, playing: 0, completed: 0, stopped: 0, score_total: 0, reviews: 0, avg_stars: null },
      hourly: [],
    };
    view();
    expect(await screen.findByText('ยังไม่มีผู้เริ่มเล่นวันนี้')).toBeTruthy();
    expect(await screen.findByText('ยังไม่มีผู้เล่นวันนี้')).toBeTruthy();
  });

  it('stops the hourly chart at the current hour', async () => {
    view();
    const table = await screen.findByRole('table', { name: 'ผู้เริ่มเล่นรายชั่วโมง' });
    expect(within(table).getByText('14:00 น.')).toBeTruthy();
    expect(within(table).queryByText('15:00 น.')).toBeNull();
  });

  it('keeps camera trouble at every station inside one short card', async () => {
    dash = baseDash();
    dash.alerts.camera = Array.from({ length: 10 }, (_, i) => ({
      station_id: i + 1,
      name: `โรงเรือน ${i + 1}`,
      plays_today: 10,
      fallback_plays_today: 8,
      pct: 80,
    }));
    view();
    await screen.findByText('อีก 7 สถานีมีปัญหากล้อง');
    const card = screen.getByRole('region', { name: 'ต้องดูแล' });
    expect(within(card).getAllByRole('button', { name: /^เปิดเกมสำรองที่สถานี/ })).toHaveLength(3);
    expect(within(card).getByText('อีก 7 สถานีมีปัญหากล้อง')).toBeTruthy();
    expect(within(card).getByRole('link', { name: 'ดูทุกสถานี' }).getAttribute('href')).toBe('/admin/stations');
  });

  it('lists only the matters that have something waiting', async () => {
    dash = baseDash();
    dash.alerts = { ...dash.alerts, review_plays: 2, refund_candidates: 0 };
    view();
    await screen.findByText('คะแนนผิดปกติ 2 รายการ');
    const card = screen.getByRole('region', { name: 'ต้องดูแล' });
    expect(within(card).getByText('คะแนนผิดปกติ 2 รายการ')).toBeTruthy();
    expect(within(card).queryByText(/รอคืนเงิน/)).toBeNull();
    expect(within(card).queryByText(/ชื่อเล่นถูกรายงาน/)).toBeNull();
  });

  it('shows the latest eight players until the whole list is asked for', async () => {
    pages['/admin/today-players?limit=20'] = {
      rows: Array.from({ length: 12 }, (_, i) => row(60 - i, `ผู้เล่น ${i + 1}`, 'playing')),
      next: null,
    };
    view();
    const list = await screen.findByRole('region', { name: 'ผู้เล่นวันนี้ทั้งหมด' });
    await within(list).findByText('ผู้เล่น 8');
    expect(within(list).queryByText('ผู้เล่น 9')).toBeNull();
    fireEvent.click(within(list).getByRole('button', { name: 'ดูรายชื่อที่เหลือ' }));
    expect(within(list).getByText('ผู้เล่น 12')).toBeTruthy();
    expect(within(list).queryByRole('button')).toBeNull();
  });
});
