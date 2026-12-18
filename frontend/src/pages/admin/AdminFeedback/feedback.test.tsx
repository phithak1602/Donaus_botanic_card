import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminFeedbackComment, AdminFeedbackComments, AdminFeedbackSummary } from '@bcq/shared';

const gets: string[] = [];
let summary: AdminFeedbackSummary;
let comments: Record<string, AdminFeedbackComments>;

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
        if (path.startsWith('/admin/feedback/comments'))
          return comments[path] ?? { rows: [], counts: { all: 0, text: 0, low: 0 }, next: null };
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
  stations: 10,
  comment: text,
  created_at: '2026-12-18T07:02:00.000Z',
});

function view(url = '/admin/feedback') {
  markTourSeen(adminTourKey(7));
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <AdminFeedback />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  gets.length = 0;
  summary = {
    from: '2026-12-12',
    to: '2026-12-18',
    reviews: 512,
    finished_runs: 1248,
    avg_stars: 4.6,
    stars: [6, 14, 36, 108, 348],
    fav: [
      { station_id: 8, game: 'rainforest_ar', n: 131 },
      { station_id: 10, game: 'butterfly_ar', n: 105 },
    ],
  };
  comments = {
    '/admin/feedback/comments?days=7&filter=all&limit=20': {
      rows: [comment(41, 'ฟ้าใส', 5, 'สนุกมาก อยากให้มีจุดนั่งพักเพิ่ม'), comment(40, 'ต้นกล้า', 2, null)],
      counts: { all: 512, text: 203, low: 20 },
      next: '1797577320000_40',
    },
    '/admin/feedback/comments?days=7&filter=low&limit=20': {
      rows: [comment(40, 'ต้นกล้า', 2, null)],
      counts: { all: 512, text: 203, low: 20 },
      next: null,
    },
  };
});
afterEach(cleanup);

describe('AdminFeedback', () => {
  it('shows the average, the response rate and the star bars for the last 7 days by default', async () => {
    view();
    expect(await screen.findByText('4.6')).toBeTruthy();
    expect(screen.getByText('41%')).toBeTruthy();
    expect(screen.getByText('ตอบ 512 จากผู้เล่นที่จบรอบ 1,248 คน')).toBeTruthy();
    const stars = screen.getByRole('region', { name: 'ให้กี่ดาว' });
    expect(within(stars).getByText('348')).toBeTruthy();
    expect(screen.getByRole('button', { name: '7 วันล่าสุด' }).getAttribute('aria-pressed')).toBe('true');
    expect(gets).toContain('/admin/feedback?days=7');
  });

  it('names favourite games the way players saw them', async () => {
    view();
    const fav = await screen.findByRole('region', { name: 'เกมที่ชอบที่สุด' });
    expect(within(fav).getByText('AR ป่าฝน')).toBeTruthy();
    expect(within(fav).getByText('AR จับผีเสื้อ')).toBeTruthy();
    const list = screen.getByRole('region', { name: 'ข้อความจากผู้เล่น' });
    expect((await within(list).findAllByText('เกมที่ชอบ: ผึ้งผสมเกสร')).length).toBe(2);
  });

  it('switches the range', async () => {
    view();
    await screen.findByText('4.6');
    fireEvent.click(screen.getByRole('button', { name: 'วันนี้' }));
    await screen.findByRole('button', { name: 'วันนี้', pressed: true });
    expect(gets).toContain('/admin/feedback?days=1');
  });

  it('lists comments and filters to low stars', async () => {
    view();
    const list = await screen.findByRole('region', { name: 'ข้อความจากผู้เล่น' });
    expect(await within(list).findByText('สนุกมาก อยากให้มีจุดนั่งพักเพิ่ม')).toBeTruthy();
    expect(within(list).getByText('ไม่ได้เขียนข้อความ')).toBeTruthy();
    fireEvent.click(within(list).getByRole('button', { name: '1 ถึง 2 ดาว 20' }));
    await within(list).findByRole('button', { name: '1 ถึง 2 ดาว 20', pressed: true });
    expect(gets).toContain('/admin/feedback/comments?days=7&filter=low&limit=20');
    await waitFor(() => expect(within(list).queryByText('ฟ้าใส')).toBeNull());
  });

  it('says what to do when nobody has answered yet', async () => {
    summary = { ...summary, reviews: 0, finished_runs: 0, avg_stars: null, stars: [0, 0, 0, 0, 0], fav: [] };
    comments = {};
    view();
    expect(await screen.findByText('ยังไม่มีผู้ตอบแบบรีวิวในช่วงนี้')).toBeTruthy();
  });
});
