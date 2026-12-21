import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DuelBoardMine, DuelBoardResponse, DuelTier } from '@bcq/shared';

const gets: string[] = [];
const posts: [string, unknown][] = [];
let mine: DuelBoardMine | null = null;
let rows: DuelBoardResponse['rows'] = [];
let fail = false;

const row = (
  rank: number,
  name: string,
  wins: number,
  losses: number,
  tier: DuelTier | null = null,
  is_me = false,
) => ({
  rank,
  name,
  wins,
  losses,
  tier,
  is_me,
  user_id: 100 + rank,
});

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string): Promise<DuelBoardResponse> => {
        gets.push(path);
        if (fail) throw new Error('down');
        const period = path.endsWith('period=all') ? 'all' : 'season';
        return { period, season: null, rows, total: rows.length, mine, updated_at: '2027-01-15T05:00:00.000Z' };
      }),
      post: vi.fn(async (path: string, body: unknown) => {
        posts.push([path, body]);
        return { ok: true, already: false };
      }),
    },
  };
});

vi.mock('react-i18next', async (importOriginal) => {
  const real = await importOriginal<typeof import('react-i18next')>();
  const t = (key: string, vars?: Record<string, unknown>) => (vars ? `${key}:${Object.values(vars).join('/')}` : key);
  return { ...real, useTranslation: () => ({ t }) };
});

const { default: DuelRanking } = await import('./index');

function Search() {
  return <output data-testid="search">{useLocation().search}</output>;
}

function open(url = '/duel/ranking') {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <DuelRanking />
        <Search />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const tab = (name: string) => screen.getByRole('tab', { name });

beforeEach(() => {
  gets.length = 0;
  posts.length = 0;
  fail = false;
  mine = { rank: 4, wins: 3, losses: 2, tier: 'seed', state: 'ranked' };
  rows = [row(1, 'ใบบัว', 9, 1), row(2, 'ใบเตย', 7, 3), row(3, 'ลูกหว้า', 5, 5), row(4, 'ฉันเอง', 3, 2, null, true)];
});
afterEach(cleanup);

describe('DuelRanking', () => {
  it('opens on the season, with two periods only', async () => {
    open();
    await screen.findByText('ใบบัว');
    expect(screen.getAllByRole('tab').map((b) => b.textContent)).toEqual([
      'leaderboard_season',
      'leaderboard_all_time',
    ]);
    expect(tab('leaderboard_season').getAttribute('aria-selected')).toBe('true');
    expect(gets).toEqual(['/leaderboard/duel?period=season']);
  });

  it('shows wins on the podium, wins and losses in the rows and in my row', async () => {
    open();
    await screen.findByText('ใบบัว');
    expect(screen.getByText('duelrank_wins:9')).toBeTruthy();
    expect(screen.getAllByText('duelrank_record:3/2')).toHaveLength(2);
    expect(screen.getByText('leaderboard_rank_n:4')).toBeTruthy();
    expect(screen.getByText('leaderboard_you')).toBeTruthy();
  });

  it('all time is kept in the URL and survives a refresh', async () => {
    open();
    await screen.findByText('ใบบัว');
    fireEvent.click(tab('leaderboard_all_time'));
    await waitFor(() => expect(gets.at(-1)).toBe('/leaderboard/duel?period=all'));
    expect(screen.getByTestId('search').textContent).toBe('?period=all');
    cleanup();
    gets.length = 0;
    open('/duel/ranking?period=all');
    await screen.findByText('ใบบัว');
    expect(gets).toEqual(['/leaderboard/duel?period=all']);
  });

  it('tells a player without a win what to do, and shows a reported player the name check', async () => {
    mine = { rank: null, wins: 0, losses: 2, tier: null, state: 'no_wins' };
    open();
    await screen.findByText('duelrank_no_wins');
    cleanup();
    mine = { rank: null, wins: 3, losses: 2, tier: 'seed', state: 'under_review' };
    open();
    await screen.findByText('leaderboard_under_review');
  });

  it('has its own empty text and a retry after an error', async () => {
    rows = [];
    open();
    await screen.findByText('duelrank_empty');
    cleanup();
    fail = true;
    open();
    const retry = await screen.findByRole('button', { name: 'common_try_again' });
    fail = false;
    rows = [row(1, 'ใบบัว', 9, 1)];
    fireEvent.click(retry);
    await screen.findByText('ใบบัว');
  });

  it("reports another player's name; my own row is not a button", async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'duelrank_row_aria:1/ใบบัว/9/1' }));
    fireEvent.click(screen.getByRole('button', { name: 'leaderboard_report_send' }));
    await screen.findByText('leaderboard_report_done');
    expect(posts).toEqual([['/reports/nickname', { user_id: 101 }]]);
    expect(screen.queryByRole('button', { name: 'duelrank_row_aria:4/ฉันเอง/3/2' })).toBeNull();
  });

  it('shows the tier icon on the podium, in the rows and in my row, and says it to a screen reader', async () => {
    rows = [
      row(1, 'ใบบัว', 61, 1, 'king'),
      row(2, 'ใบเตย', 7, 3),
      row(3, 'ลูกหว้า', 5, 5, 'sprout'),
      row(4, 'ฉันเอง', 3, 2, 'seed', true),
    ];
    const { container } = open();
    await screen.findByText('ใบบัว');
    const icons = [...container.querySelectorAll('img[data-tier]')].map((i) => i.getAttribute('data-tier'));
    expect(icons).toEqual(['king', 'sprout', 'seed', 'seed']);
    expect(screen.getByRole('button', { name: 'duelrank_row_tier_aria:1/ใบบัว/61/1/duelrank_tier_king' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'duelrank_row_aria:2/ใบเตย/7/3' })).toBeTruthy();
  });
});
