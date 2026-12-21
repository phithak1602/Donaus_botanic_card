import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminDashboard, AdminTodayPlayers } from '@bcq/shared';

const gets: string[] = [];
let dash: AdminDashboard | Error;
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
        if (path === '/admin/dashboard') {
          if (dash instanceof Error) throw dash;
          return dash;
        }
        if (path === '/admin/review/counts') return { plays: 2, names: 1 };
        if (path.startsWith('/admin/today-players')) return pages[path] ?? { rows: [], next: null };
        throw new real.ApiError('NOT_FOUND', 404);
      }),
    },
  };
});

const { ApiError } = await import('@/api/client');
const { markTourSeen } = await import('@/components/GuideTour');
const { adminTourKey } = await import('../_shared/AdminTour');
const { default: AdminDashboardPage } = await import('./index');

const NOTHING: AdminDashboard['alerts'] = { crowded: [], camera: [], review_plays: 0, reported_names: 0 };

function baseDash(): AdminDashboard {
  return {
    date: '2026-12-18',
    generated_at: '2026-12-18T07:35:00.000Z',
    today: { players: 412, playing: 96, completed: 260, reviews: 120, avg_stars: 4.6 },
    discounts: { baht: 6940, count: 130 },
    busy_players: 25,
    alerts: NOTHING,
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

function Address() {
  return <output data-testid="address">{useLocation().search}</output>;
}

function view(address = '/admin', tourSeenBefore = true) {
  if (tourSeenBefore) markTourSeen(adminTourKey(7));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[address]}>
        <AdminDashboardPage />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const matters = (panel: HTMLElement) =>
  within(panel)
    .getAllByRole('listitem')
    .map((li) => ({
      title: li.querySelector(':scope > div > div')?.textContent,
      to: within(li).getByRole('link').getAttribute('href'),
    }));

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  gets.length = 0;
  dash = baseDash();
  for (const k of Object.keys(pages)) delete pages[k];
});
afterEach(cleanup);

describe('AdminDashboard', () => {
  it('shows today in one strip of numbers under one page title', async () => {
    view();
    expect(await screen.findByText('412')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'ภาพรวมวันนี้' })).toBeTruthy();
    const strip = screen.getByRole('region', { name: 'ตัวเลขสำคัญ' });
    for (const text of [
      '96 คน',
      'จาก 412 คน',
      '260 คน',
      '63% ของผู้เล่น',
      '4.6 จาก 5',
      'จาก 120 ความเห็น',
      '6,940.00 บาท',
      '130 ครั้ง',
    ])
      expect(within(strip).getByText(text)).toBeTruthy();
    expect(screen.getByText(/อัปเดต 14:35 น\./)).toBeTruthy();
  });

  it('a day with nobody playing gives zeros and says that nothing needs care', async () => {
    dash = {
      ...baseDash(),
      today: { players: 0, playing: 0, completed: 0, reviews: 0, avg_stars: null },
      discounts: { baht: 0, count: 0 },
    };
    view();
    expect(await screen.findByText('ตอนนี้ไม่มีเรื่องที่ต้องดูแล')).toBeTruthy();
    const strip = screen.getByRole('region', { name: 'ตัวเลขสำคัญ' });
    expect(within(strip).getByText('ยังไม่มีผู้เล่น')).toBeTruthy();
    expect(within(strip).getByText('ยังไม่มีความเห็น')).toBeTruthy();
    expect(within(strip).queryByText(/NaN/)).toBeNull();
  });

  it('lists crowded stations, then cameras, then scores, then names, each with a way to the page that fixes it', async () => {
    const alerts: AdminDashboard['alerts'] = {
      crowded: [
        { station_id: 1, name: 'พืชกินแมลง', now: 27 },
        { station_id: 6, name: 'บัว', now: 25 },
      ],
      camera: [{ station_id: 8, name: 'ป่าดิบชื้น', pct: 33 }],
      review_plays: 2,
      reported_names: 1,
    };
    dash = { ...baseDash(), alerts };
    view();
    await screen.findByText('สถานี 1 พืชกินแมลง คนแน่น', { selector: 'div' });
    const panel = screen.getByRole('region', { name: 'ต้องดูแล' });
    expect(matters(panel)).toEqual([
      { title: 'สถานี 1 พืชกินแมลง คนแน่น', to: '/admin/stations' },
      { title: 'สถานี 6 บัว คนแน่น', to: '/admin/stations' },
      { title: 'สถานี 8 กล้องมีปัญหา', to: '/admin/stations' },
      { title: 'คะแนนผิดปกติ 2 รายการ', to: '/admin/review' },
      { title: 'ชื่อเล่นถูกรายงาน 1 ชื่อ', to: '/admin/review?tab=name' },
    ]);
    expect(within(panel).getByText('ตอนนี้มี 27 คน เกินเกณฑ์ 25 คน')).toBeTruthy();
    expect(within(panel).getByText('ตอนนี้มี 25 คน ถึงเกณฑ์ 25 คน')).toBeTruthy();
    expect(within(panel).getByText('ผู้เล่น 33% ต้องใช้เกมสำรอง')).toBeTruthy();
  });

  it('lists only the matters that have something waiting', async () => {
    dash = { ...baseDash(), alerts: { ...NOTHING, review_plays: 2 } };
    view();
    await screen.findByText('คะแนนผิดปกติ 2 รายการ', { selector: 'div' });
    expect(matters(screen.getByRole('region', { name: 'ต้องดูแล' }))).toHaveLength(1);
  });

  it('opens the players of today in a tab kept in the address, and asks for them only then', async () => {
    pages['/admin/today-players?limit=20'] = { rows: [row(31, 'ฟ้าใส', 'playing')], next: null };
    view();
    await screen.findByText('412');
    expect(gets.some((p) => p.startsWith('/admin/today-players'))).toBe(false);
    fireEvent.click(screen.getByRole('tab', { name: 'ผู้เล่นวันนี้' }));
    expect(await screen.findByRole('link', { name: 'ฟ้าใส' })).toBeTruthy();
    expect(screen.getByTestId('address').textContent).toBe('?tab=players');
  });

  it('lists the players of today, links each to the players page and loads the next page', async () => {
    pages['/admin/today-players?limit=20'] = {
      rows: [row(31, 'ฟ้าใส', 'playing'), row(30, 'ต้นกล้า', 'completed')],
      next: 30,
    };
    pages['/admin/today-players?limit=20&before=30'] = { rows: [row(12, 'มะปราง', 'stopped')], next: null };
    view('/admin?tab=players');
    const link = await screen.findByRole('link', { name: 'ฟ้าใส' });
    expect(link.getAttribute('href')).toBe(`/admin/pins?tab=all&q=${encodeURIComponent('ฟ้าใส')}`);
    const list = screen.getByRole('region', { name: 'ผู้เล่นวันนี้' });
    expect(within(list).getByText('ทีมใบไม้')).toBeTruthy();
    expect(within(list).getByText('10/10')).toBeTruthy();
    expect(within(list).getByText('ครบแล้ว')).toBeTruthy();
    fireEvent.click(within(list).getByRole('button', { name: 'แสดงเพิ่ม' }));
    expect(await within(list).findByText('มะปราง')).toBeTruthy();
    expect(within(list).getByText('เลิกก่อนครบ')).toBeTruthy();
    expect(gets).toContain('/admin/today-players?limit=20&before=30');
    expect(within(list).queryByRole('button', { name: 'แสดงเพิ่ม' })).toBeNull();
  });

  it('says when nobody has played today', async () => {
    view('/admin?tab=players');
    expect(await screen.findByText('ยังไม่มีผู้เล่นวันนี้')).toBeTruthy();
  });

  it('starts the tour by itself the first time only, and can point at the first button to press', async () => {
    dash = { ...baseDash(), alerts: { ...NOTHING, review_plays: 2 } };
    view('/admin', false);
    expect(await screen.findByText('ตัวเลขของวันนี้')).toBeTruthy();
    expect(screen.getByText('1 จาก 4')).toBeTruthy();
    expect(document.querySelector('[data-tour="attention"]')?.textContent).toContain('ตรวจคะแนน');
    cleanup();
    view('/admin', false);
    await screen.findByText('คะแนนผิดปกติ 2 รายการ', { selector: 'div' });
    expect(screen.queryByText('ตัวเลขของวันนี้')).toBeNull();
  });

  it('says in plain Thai that loading failed and loads again', async () => {
    dash = new ApiError('INTERNAL', 500);
    view();
    expect(await screen.findByText('ระบบขัดข้อง ลองใหม่อีกครั้งในอีกสักครู่')).toBeTruthy();
    dash = baseDash();
    fireEvent.click(screen.getByRole('button', { name: 'ลองโหลดอีกครั้ง' }));
    expect(await screen.findByText('412')).toBeTruthy();
  });
});
