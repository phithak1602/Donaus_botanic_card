import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminRanking, AdminRankingRow } from '@bcq/shared';

const gets: string[] = [];
let answer: (path: string) => AdminRanking | Error;

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        if (path === '/admin/me') return { id: 3, username: 'mali', display_name: 'มะลิ', role: 'staff' };
        if (path === '/admin/review/counts') return { plays: 0, names: 0 };
        if (path.startsWith('/admin/ranking') || path.startsWith('/admin/stats')) gets.push(path);
        if (path.startsWith('/admin/ranking')) {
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

const row = (rank: number, over: Partial<AdminRankingRow> = {}): AdminRankingRow => ({
  rank,
  user_id: rank,
  nickname: `คนที่ ${rank}`,
  phone_masked: '08x-xxx-1234',
  score: 20000 - rank,
  play_date: '2026-12-20',
  completed: true,
  stations_played: 10,
  ...over,
});

const ranking = (over: Partial<AdminRanking> = {}): AdminRanking => ({
  mode: 'medium',
  season: 2,
  seasons: [
    { id: 2, name_th: 'ฤดูกาล 2' },
    { id: 1, name_th: 'ฤดูกาล 1' },
  ],
  rows: [row(1, { nickname: 'ใบเตย', score: 26400 }), row(2, { completed: false, stations_played: 3 })],
  total: 2,
  held: 0,
  page: 1,
  per_page: 20,
  stations_total: 10,
  generated_at: '2026-12-21T04:22:00.000Z',
  ...over,
});

function Address() {
  return <output data-testid="address">{useLocation().search}</output>;
}
const address = () => screen.getByTestId('address').textContent;

function view(at = '/admin/stats?tab=rank') {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[at]}>
        <AdminStats />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const table = () => screen.findByRole('table', { name: 'อันดับคะแนน' });

beforeEach(() => {
  gets.length = 0;
  answer = () => ranking();
});
afterEach(cleanup);

describe('score ranking of the stats page', () => {
  it('shows who has the highest score of the season, without loading the play statistics', async () => {
    view();
    const rows = within(await table()).getAllByRole('row');
    const cells = (i: number) =>
      within(rows[i])
        .getAllByRole('cell')
        .map((c) => c.textContent);
    expect(cells(1)).toEqual(['1', 'ใบเตย', '26,400', '08x-xxx-1234', '20 ธ.ค. 2569', 'เล่นครบ 10 ด่าน']);
    expect(cells(2).at(-1)).toBe('เล่นแล้ว 3 จาก 10 ด่าน');
    expect(within(rows[0]).getAllByRole('columnheader').at(-1)?.textContent).toBe('เล่นไปกี่ด่าน');
    expect(screen.getByRole('link', { name: 'ใบเตย' }).getAttribute('href')).toBe(
      `/admin/pins?tab=all&q=${encodeURIComponent('ใบเตย')}`,
    );
    expect(screen.getByRole('combobox', { name: 'ฤดูกาล: ฤดูกาล 2' })).toBeTruthy();
    expect(gets).toEqual(['/admin/ranking?mode=medium&page=1']);
    expect(screen.queryByText(/ยังไม่ขึ้นอันดับ/)).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'เลือกหน้า' })).toBeNull();
  });

  it('keeps the chosen level and season in the address and starts from the first page', async () => {
    answer = () => ranking({ total: 45, page: 3 });
    view('/admin/stats?tab=rank&page=3');
    await table();
    fireEvent.click(screen.getByRole('button', { name: 'ยาก' }));
    await waitFor(() => expect(gets.at(-1)).toBe('/admin/ranking?mode=hard&page=1'));
    expect(address()).toBe('?tab=rank&mode=hard');
    fireEvent.click(screen.getByRole('combobox', { name: /^ฤดูกาล/ }));
    fireEvent.click(await screen.findByRole('option', { name: 'ทุกฤดูกาล' }));
    await waitFor(() => expect(gets.at(-1)).toBe('/admin/ranking?mode=hard&season=all&page=1'));
    expect(address()).toBe('?tab=rank&mode=hard&season=all');
  });

  it('turns pages, and goes back to the last page when the address asks for too many', async () => {
    answer = () => ranking({ total: 45 });
    view('/admin/stats?tab=rank&page=9');
    await waitFor(() => expect(gets.at(-1)).toBe('/admin/ranking?mode=medium&page=3'));
    fireEvent.click(await screen.findByRole('button', { name: 'หน้าแรก' }));
    await waitFor(() => expect(gets.at(-1)).toBe('/admin/ranking?mode=medium&page=1'));
    expect(address()).toBe('?tab=rank');
  });

  it('says how many people wait for a check and links to that page', async () => {
    answer = () => ranking({ held: 3 });
    view();
    expect(await screen.findByText(/อีก 3 คนยังไม่ขึ้นอันดับ/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ไปหน้าเรื่องที่ต้องตรวจ' }).getAttribute('href')).toBe('/admin/review');
  });

  it('says so when nobody has a score yet', async () => {
    answer = () => ranking({ rows: [], total: 0 });
    view();
    expect(await screen.findByText('ยังไม่มีคะแนนระดับปานกลางในฤดูกาลที่เลือก')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('ignores a level or season in the address that does not exist', async () => {
    answer = (path) => (path.includes('season=77') ? new ApiError('SEASON_NOT_FOUND', 404) : ranking());
    view('/admin/stats?tab=rank&mode=expert&season=77&page=-2');
    await table();
    expect(gets).toEqual(['/admin/ranking?mode=medium&season=77&page=1', '/admin/ranking?mode=medium&page=1']);
    expect(address()).not.toContain('season');
  });

  it('says in plain Thai that loading failed and loads again', async () => {
    answer = () => new ApiError('INTERNAL', 500);
    view();
    expect(await screen.findByText('ระบบขัดข้อง ลองใหม่อีกครั้งในอีกสักครู่')).toBeTruthy();
    answer = () => ranking();
    fireEvent.click(screen.getByRole('button', { name: 'ลองโหลดอีกครั้ง' }));
    expect(await table()).toBeTruthy();
  });
});
