import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminFeedbackComment, AdminFeedbackComments, AdminFeedbackSummary } from '@bcq/shared';

const gets: string[] = [];
let summary: AdminFeedbackSummary;
let comments: (query: URLSearchParams) => AdminFeedbackComments;

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        gets.push(path);
        if (path === '/admin/me') return { id: 7, username: 'somying', display_name: 'สมหญิง ใจดี', role: 'admin' };
        if (path === '/admin/review/counts') return { plays: 0, names: 0 };
        if (path.startsWith('/admin/feedback/comments')) return comments(new URLSearchParams(path.split('?')[1]));
        if (path.startsWith('/admin/feedback')) return summary;
        throw new real.ApiError('NOT_FOUND', 404);
      }),
    },
  };
});

const { markTourSeen } = await import('@/components/GuideTour');
const { adminTourKey } = await import('../_shared/AdminTour');
const { default: AdminFeedback } = await import('./index');

const comment = (run_id: number, nickname: string, stars: number, text: string | null): AdminFeedbackComment => ({
  run_id,
  nickname,
  stars,
  fav_game: 'pollinator',
  comment: text,
  created_at: '2026-12-18T07:02:00.000Z',
});

function Address() {
  const { search } = useLocation();
  return <output data-testid="address">{search}</output>;
}

const address = () => new URLSearchParams(screen.getByTestId('address').textContent ?? '');
const lastAsked = () =>
  new URLSearchParams(
    gets
      .filter((g) => g.includes('/comments'))
      .at(-1)
      ?.split('?')[1],
  );

function view(url = '/admin/feedback?from=2026-12-12&to=2026-12-18') {
  markTourSeen(adminTourKey(7));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <AdminFeedback />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  gets.length = 0;
  summary = {
    from: '2026-12-12',
    to: '2026-12-18',
    season_start: '2026-12-01',
    reviews: 512,
    finished_runs: 1248,
    avg_stars: 4.6,
    stars: [6, 14, 36, 108, 348],
    fav: [
      { station_id: 8, game: 'rainforest_ar', n: 131 },
      { station_id: 10, game: 'butterfly_ar', n: 105 },
    ],
  };
  comments = (query) => ({
    rows:
      query.get('stars') === '2'
        ? [comment(40, 'ต้นกล้า', 2, null)]
        : [comment(41, 'ใบเตย', 5, 'สนุกมาก อยากให้มีจุดนั่งพักเพิ่ม'), comment(40, 'ต้นกล้า', 2, 'ร้อนมาก')],
    total: query.get('stars') === '2' ? 1 : 25,
    page: Number(query.get('page') ?? 1),
    per_page: 10,
  });
});
afterEach(cleanup);

const list = () => screen.findByRole('region', { name: 'ความเห็น' });

describe('AdminFeedback', () => {
  it('sums up the chosen days: average, how many answered, stars and favourite games', async () => {
    view();
    const top = await screen.findByRole('region', { name: 'สรุปความเห็น' });
    expect(await within(top).findByText('4.6')).toBeTruthy();
    expect(within(top).getByText('512 ความเห็น จาก 1,248 คนที่เล่นจบ')).toBeTruthy();
    expect(within(top).getByText('348 คน')).toBeTruthy();
    expect(within(top).getByText('AR ป่าฝน')).toBeTruthy();
    expect(within(top).getByText('131 คน')).toBeTruthy();
    expect(gets).toContain('/admin/feedback?from=2026-12-12&to=2026-12-18');
  });

  it('offers the whole season as a range', async () => {
    view();
    await screen.findByText('4.6');
    fireEvent.click(screen.getByRole('button', { name: /เลือกช่วงวันที่/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'ตลอดฤดูกาล' }));
    expect((screen.getByLabelText('ตั้งแต่') as HTMLInputElement).value).toBe('1 ธ.ค. 2569');
  });

  it('opens on written reviews, newest first', async () => {
    view();
    const box = await list();
    expect(await within(box).findByText('สนุกมาก อยากให้มีจุดนั่งพักเพิ่ม')).toBeTruthy();
    expect(within(box).getByRole('button', { name: 'มีข้อความ' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(box).getAllByText('ชอบเกมผึ้งผสมเกสร')).toHaveLength(2);
    expect(Object.fromEntries(lastAsked())).toMatchObject({ text: '1', sort: 'new', page: '1', from: '2026-12-12' });
    expect(lastAsked().has('stars')).toBe(false);
  });

  it('filters by one star count and keeps it in the address', async () => {
    view('/admin/feedback?from=2026-12-12&to=2026-12-18&page=2');
    const box = await list();
    fireEvent.click(await within(box).findByRole('button', { name: '2 ดาว' }));
    expect(await within(box).findByText('ไม่ได้เขียนข้อความ')).toBeTruthy();
    expect(Object.fromEntries(lastAsked())).toMatchObject({ stars: '2', page: '1' });
    expect(lastAsked().has('text')).toBe(false);
    expect(address().get('show')).toBe('2');
    expect(address().has('page')).toBe(false);
  });

  it('sorts the lowest stars first', async () => {
    view();
    const box = await list();
    fireEvent.click(await within(box).findByRole('combobox', { name: 'เรียงตาม: ล่าสุดก่อน' }));
    fireEvent.click(await screen.findByRole('option', { name: 'ดาวน้อยก่อน' }));
    expect(await within(box).findByRole('combobox', { name: 'เรียงตาม: ดาวน้อยก่อน' })).toBeTruthy();
    expect(lastAsked().get('sort')).toBe('low');
    expect(address().get('sort')).toBe('low');
  });

  it('turns pages', async () => {
    view();
    const box = await list();
    fireEvent.click(await within(box).findByRole('button', { name: 'หน้า 2' }));
    expect(await within(box).findByText('แสดง 11 ถึง 20 จาก 25 ความเห็น')).toBeTruthy();
    expect(lastAsked().get('page')).toBe('2');
    expect(address().get('page')).toBe('2');
  });

  it('says what to do when nobody has answered, and keeps the summary in place', async () => {
    summary = { ...summary, reviews: 0, finished_runs: 0, avg_stars: null, stars: [0, 0, 0, 0, 0], fav: [] };
    comments = () => ({ rows: [], total: 0, page: 1, per_page: 10 });
    view();
    expect(await screen.findByText('ยังไม่มีความเห็นในช่วงนี้')).toBeTruthy();
    expect(screen.getByText('0 ความเห็น จาก 0 คนที่เล่นจบ')).toBeTruthy();
    expect(screen.getByText('ยังไม่มีคนเลือกเกมที่ชอบ')).toBeTruthy();
  });

  it('offers all reviews when only the chosen filter is empty', async () => {
    comments = (query) => ({
      rows: query.get('text') || query.get('stars') ? [] : [comment(41, 'ใบเตย', 5, null)],
      total: query.get('text') || query.get('stars') ? 0 : 1,
      page: 1,
      per_page: 10,
    });
    view();
    expect(await screen.findByText('ไม่มีความเห็นที่มีข้อความในช่วงนี้')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ดูทั้งหมด' }));
    expect(await screen.findByText('ใบเตย')).toBeTruthy();
    expect(address().get('show')).toBe('all');
  });
});
