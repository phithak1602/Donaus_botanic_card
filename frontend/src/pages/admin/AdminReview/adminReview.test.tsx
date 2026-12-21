import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminReviewDoneItem, AdminReviewName, AdminReviewPlay, AdminReviewSummary } from '@bcq/shared';
import extra from '@/i18n/extra/rename.json';

let plays: AdminReviewPlay[];
let names: AdminReviewName[];
let done: AdminReviewDoneItem[];
let summary: AdminReviewSummary;
let suggestions: string[];
let onPost: (path: string, body: unknown) => unknown;
const gets: string[] = [];
const posts: { path: string; body: unknown }[] = [];

const counts = () => ({ plays: plays.length, names: names.length });
const paged = <T,>(items: T[]) => ({ items, paging: { page: 1, per_page: 20, total: items.length } });

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        gets.push(path);
        if (path === '/admin/me') return { id: 1, username: 'counter', display_name: 'เคาน์เตอร์', role: 'staff' };
        if (path === '/admin/review/counts') return counts();
        if (path === '/admin/review/summary') return summary;
        if (path.startsWith('/admin/review/names/suggest')) return { name: suggestions.shift() };
        if (path.startsWith('/admin/review/plays')) return { ...paged(plays), counts: counts() };
        if (path.startsWith('/admin/review/names')) return { ...paged(names), counts: counts() };
        if (path.startsWith('/admin/review/done')) return paged(done);
        throw new real.ApiError('NOT_FOUND', 404);
      }),
      post: vi.fn(async (path: string, body: unknown) => {
        posts.push({ path, body });
        return onPost(path, body);
      }),
    },
  };
});

const { ApiError } = await import('@/api/client');
const { default: AdminReview } = await import('./index');

const play = (id: number, nickname: string, extraFields: Partial<AdminReviewPlay> = {}): AdminReviewPlay => ({
  id,
  status: 'pending',
  player: { id: 500 + id, nickname, age_group: 'adult', nickname_status: 'ok' },
  run: { id: 900 + id, mode: 'medium', play_date: '2026-12-20', run_score: 1580, run_score_without: 830, group: null },
  station_id: 2,
  spot: null,
  game_type: 'fb_spotdiff',
  is_fallback: false,
  raw_score: 5,
  step: 10,
  atk: 2000,
  tier: 'legend',
  gp_awarded: 200,
  duration_ms: 4000,
  flags: ['too_fast'],
  digest: {},
  limit_seconds: 60,
  theoretical_max: 5,
  created_at: '2026-12-20T03:16:00.000Z',
  created_date: '2026-12-20',
  created_time: '10:16',
  ...extraFields,
});

const reported = (id: number, name: string, extraFields: Partial<AdminReviewName> = {}): AdminReviewName => ({
  kind: 'user',
  id,
  name,
  group_kind: null,
  age_group: 'adult',
  status: 'reported',
  reports: 1,
  reporters: 1,
  reasons: ['ชื่อไม่สุภาพ'],
  first_report_at: '2026-12-20T03:57:00.000Z',
  last_report_at: '2026-12-20T03:57:00.000Z',
  last_report_date: '2026-12-20',
  last_report_time: '10:57',
  ...extraFields,
});

function view(at = '/admin/review') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[at]}>
        <AdminReview />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const dialog = async () => {
  await waitFor(() => expect(document.querySelector('dialog.admin-dialog[open]')).not.toBeNull());
  return within(document.querySelector('dialog.admin-dialog[open]') as HTMLDialogElement);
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
  plays = [play(1, 'มะลิ'), play(3, 'ใบเตย', { flags: ['tap_rate'], digest: { maxTapsPerSecond: 40 } })];
  names = [reported(7, 'นนท์')];
  done = [];
  suggestions = ['นักสำรวจใบไม้42', 'นักสะสมเฟิน10'];
  summary = {
    waiting: 3,
    oldest: { kind: 'play', name: 'มะลิ', at: new Date(Date.now() - 66 * 60_000).toISOString() },
    done_today: 0,
  };
  onPost = () => ({ ok: true });
});
afterEach(cleanup);

describe('AdminReview scores', () => {
  it('shows why each score is held, what waits longest, and never points staff to the finance page', async () => {
    view();
    expect(await screen.findByText('จบใน 4 วินาที')).toBeTruthy();
    expect(screen.getByText('แตะ 40 ครั้งต่อวินาที')).toBeTruthy();
    expect(screen.getAllByText('สถานี 2 จับผิดภาพพืช')).toHaveLength(2);
    const strip = screen.getByRole('region', { name: 'ตัวเลขสำคัญ' });
    expect(await within(strip).findByText('1 ชม. 6 นาที')).toBeTruthy();
    expect(within(strip).getByText('คะแนนของมะลิ')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'คะแนนผิดปกติ 2' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'ชื่อที่ถูกรายงาน 1' })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/การเงิน|คืนเงิน/);
  });

  it('confirms at once and keeps the row in its place, marked as decided', async () => {
    onPost = () => ({ ok: true, id: 1, status: 'confirmed', run_score: 1580, counts: { plays: 1, names: 1 } });
    view();
    fireEvent.click((await screen.findAllByRole('button', { name: 'ยืนยันคะแนน' }))[0]);
    expect(await screen.findByText('ยืนยันคะแนนแล้ว')).toBeTruthy();
    expect(posts).toEqual([{ path: '/admin/review/plays/1', body: { decision: 'ok', note: null } }]);
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: 'ยืนยันคะแนน' })).toHaveLength(1);
    expect(screen.getByRole('tab', { name: 'คะแนนผิดปกติ 1' })).toBeTruthy();
  });

  it('asks before cutting a score, says what the player loses, and passes the note on', async () => {
    onPost = () => ({
      ok: true,
      id: 1,
      status: 'voided',
      run_score: 830,
      gp_reversed: 200,
      gp_uncollected: 0,
      counts: { plays: 1, names: 1 },
    });
    view();
    fireEvent.click((await screen.findAllByRole('button', { name: 'ตัดคะแนน' }))[0]);
    const d = await dialog();
    expect(posts).toEqual([]);
    expect(d.getByText(/1,580 เหลือ 830/)).toBeTruthy();
    fireEvent.change(d.getByLabelText(/บันทึกของผู้ตรวจ/), { target: { value: 'ใช้โปรแกรมช่วย' } });
    fireEvent.click(d.getByRole('button', { name: 'ตัดคะแนน' }));
    await waitFor(() =>
      expect(posts).toEqual([{ path: '/admin/review/plays/1', body: { decision: 'void', note: 'ใช้โปรแกรมช่วย' } }]),
    );
    expect(await screen.findByText('ตัดคะแนนแล้ว')).toBeTruthy();
    expect(screen.getByText('ตัดคะแนนของมะลิแล้ว คะแนนรอบเหลือ 830 หัก 200 GP')).toBeTruthy();
  });

  it('says so when a colleague already decided the score', async () => {
    onPost = () => {
      throw new ApiError('ALREADY_REVIEWED', 409);
    };
    view();
    fireEvent.click((await screen.findAllByRole('button', { name: 'ยืนยันคะแนน' }))[0]);
    expect(await screen.findByText('คะแนนของมะลิมีคนตรวจไปแล้ว โหลดหน้านี้ใหม่')).toBeTruthy();
  });

  it('nothing to review has its own message', async () => {
    plays = [];
    view();
    expect(await screen.findByText('ไม่มีคะแนนที่รอตรวจ')).toBeTruthy();
  });
});

describe('AdminReview names', () => {
  it('gives the name that staff saw, after drawing another one, with the text the player will read', async () => {
    onPost = () => ({ ok: true, name: 'นักสะสมเฟิน10', old_name: 'นนท์', counts: { plays: 2, names: 0 } });
    view('/admin/review?tab=name');
    fireEvent.click(await screen.findByRole('button', { name: 'เปลี่ยนเป็นชื่อสุ่ม' }));
    const d = await dialog();
    expect(await d.findByText('นักสำรวจใบไม้42')).toBeTruthy();
    expect(d.getByText('ชื่อเดิม นนท์').textContent).toBe('ชื่อเดิม นนท์ ถูกรายงานว่าชื่อไม่สุภาพ');
    expect(d.getByText(extra.rename_title[0])).toBeTruthy();
    expect(d.getByText(extra.rename_body[0])).toBeTruthy();
    expect(d.getByText('ไม่บอกผู้เล่นว่าใครเป็นคนรายงาน')).toBeTruthy();
    fireEvent.click(d.getByRole('button', { name: 'สุ่มใหม่' }));
    expect(await d.findByText('นักสะสมเฟิน10')).toBeTruthy();
    fireEvent.click(d.getByRole('button', { name: 'เปลี่ยนชื่อและแจ้งผู้เล่น' }));
    await waitFor(() =>
      expect(posts).toEqual([
        { path: '/admin/review/names/user/7', body: { decision: 'replace', name: 'นักสะสมเฟิน10', note: null } },
      ]),
    );
    expect(await screen.findByText('เปลี่ยนเป็น นักสะสมเฟิน10 แล้ว')).toBeTruthy();
  });

  it('a team gets a team name and no promise of a notice', async () => {
    names = [reported(9, 'ทีมหยาบ', { kind: 'group', group_kind: 'team', age_group: null, reasons: [] })];
    suggestions = ['ทีมนักสำรวจใบไม้42'];
    view('/admin/review?tab=name');
    fireEvent.click(await screen.findByRole('button', { name: 'เปลี่ยนเป็นชื่อสุ่ม' }));
    const d = await dialog();
    expect(await d.findByText('ทีมนักสำรวจใบไม้42')).toBeTruthy();
    expect(gets).toContain('/admin/review/names/suggest?kind=team');
    expect(d.queryByText(extra.rename_title[0])).toBeNull();
    expect(d.getByRole('button', { name: 'เปลี่ยนชื่อทีม' })).toBeTruthy();
  });

  it('keeps a fine name at once', async () => {
    onPost = () => ({ ok: true, name: 'นนท์', old_name: 'นนท์', counts: { plays: 2, names: 0 } });
    view('/admin/review?tab=name');
    fireEvent.click(await screen.findByRole('button', { name: 'ชื่อนี้ใช้ได้' }));
    expect(await screen.findByText('ให้ใช้ชื่อนี้ต่อแล้ว')).toBeTruthy();
    expect(posts).toEqual([{ path: '/admin/review/names/user/7', body: { decision: 'keep', note: null } }]);
  });
});

describe('AdminReview finished', () => {
  it('lists scores and names together with who decided and when', async () => {
    const base = { station_id: null, flags: [], reasons: [], note: null, by: 'สมหญิง', at: '2026-12-20T04:00:00.000Z' };
    done = [
      { ...base, id: 2, kind: 'user', decision: 'replace', name: 'นักสะสมเฟิน10', old_name: 'นนท์' },
      { ...base, id: 1, kind: 'play', decision: 'void', name: 'มะลิ', old_name: null, station_id: 2, note: 'ใช้โปรแกรม' },
    ];
    view('/admin/review?tab=done');
    const rows = await screen.findAllByRole('row');
    expect(rows[1].textContent).toBe('นนท์ชื่อเล่นเปลี่ยนเป็น นักสะสมเฟิน10สมหญิง20 ธ.ค. 2569 11:00 น.');
    expect(rows[2].textContent).toBe('มะลิคะแนน สถานี 2ตัดคะแนนใช้โปรแกรมสมหญิง20 ธ.ค. 2569 11:00 น.');
  });

  it('says where decisions will show up while there are none', async () => {
    view('/admin/review?tab=done');
    expect(await screen.findByText('ยังไม่มีเรื่องที่ตรวจแล้ว')).toBeTruthy();
  });
});
