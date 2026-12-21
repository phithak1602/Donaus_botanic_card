import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MODES, type LeaderboardResponse, type Me, type Mode } from '@bcq/shared';

let currentRunMode: Mode | null = null;
const gets: string[] = [];

function boardFor(path: string): LeaderboardResponse {
  const url = new URL(path, 'http://x');
  const mode = (url.searchParams.get('mode') ?? 'medium') as Mode;
  return {
    kind: 'solo',
    period: 'today',
    mode,
    season: null,
    today: '2027-01-15',
    rows: [{ rank: 1, name: `top-${mode}`, score: 12000, mode, is_me: false, user_id: 5, group_id: null, date: null }],
    total: 1,
    mine: null,
    updated_at: '2027-01-15T05:00:00.000Z',
  };
}

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        gets.push(path);
        if (path === '/me/run/current')
          return { run: currentRunMode ? { id: 1, mode: currentRunMode } : null, gp_balance: 0 };
        if (path.startsWith('/leaderboard?')) return boardFor(path);
        throw new Error(`unexpected GET ${path}`);
      }),
    },
  };
});

const { default: Leaderboard } = await import('./index');

const player: Me = {
  id: 7,
  nickname: 'ใบบัว',
  age_group: 'adult',
  locale: 'th',
  prefs: {},
  phone_masked: '08x-xxx-1234',
  gp_balance: 40,
  has_pin: true,
  rename_notice: false,
};

function Search() {
  return <output data-testid="search">{useLocation().search}</output>;
}

function renderBoard(me: Me | null, url = '/leaderboard') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(['me'], me);
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route
            path="/leaderboard"
            element={
              <>
                <Leaderboard />
                <Search />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const modeTab = (mode: Mode) => screen.getByRole('tab', { name: `common_${mode}` });
const boardGets = () => gets.filter((p) => p.startsWith('/leaderboard?'));

beforeEach(() => {
  gets.length = 0;
  currentRunMode = null;
});
afterEach(cleanup);

describe('Leaderboard mode switch', () => {
  it('shows easy, medium and hard with stars; a guest sees medium', async () => {
    renderBoard(null);
    await screen.findByText('top-medium');
    expect(MODES.map((m) => modeTab(m).getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
    expect(modeTab('easy').textContent).toBe('★☆☆common_easy');
    expect(modeTab('hard').textContent).toBe('★★★common_hard');
    expect(boardGets()).toEqual(['/leaderboard?kind=solo&period=today&mode=medium']);
    expect(gets).not.toContain('/me/run/current');
  });

  it("opens on the mode of the signed-in player's current run", async () => {
    currentRunMode = 'hard';
    renderBoard(player);
    await screen.findByText('top-hard');
    expect(modeTab('hard').getAttribute('aria-selected')).toBe('true');
    expect(boardGets()).toEqual(['/leaderboard?kind=solo&period=today&mode=hard']);
  });

  it('falls back to medium for a signed-in player without a run', async () => {
    renderBoard(player);
    await screen.findByText('top-medium');
    expect(boardGets()).toEqual(['/leaderboard?kind=solo&period=today&mode=medium']);
  });

  it('the mode in the URL wins, so a refresh keeps the choice', async () => {
    currentRunMode = 'hard';
    renderBoard(player, '/leaderboard?mode=easy');
    await screen.findByText('top-easy');
    expect(modeTab('easy').getAttribute('aria-selected')).toBe('true');
    expect(boardGets()).toEqual(['/leaderboard?kind=solo&period=today&mode=easy']);
    expect(gets).not.toContain('/me/run/current');
  });

  it('ignores an unknown mode in the URL', async () => {
    renderBoard(null, '/leaderboard?mode=expert');
    await screen.findByText('top-medium');
    expect(boardGets()).toEqual(['/leaderboard?kind=solo&period=today&mode=medium']);
  });

  it('switching writes the mode to the URL, keeps other params and loads that board', async () => {
    renderBoard(null, '/leaderboard?fixture=design');
    await screen.findByText('top-medium');
    await act(async () => {
      fireEvent.click(modeTab('hard'));
    });
    await screen.findByText('top-hard');
    const search = new URLSearchParams(screen.getByTestId('search').textContent ?? '');
    expect(search.get('mode')).toBe('hard');
    expect(search.get('fixture')).toBe('design');
    expect(modeTab('hard').getAttribute('aria-selected')).toBe('true');
    expect(modeTab('medium').getAttribute('aria-selected')).toBe('false');
    await waitFor(() => expect(boardGets()).toContain('/leaderboard?kind=solo&period=today&mode=hard'));
  });

  it('every state keeps the same size and font weight, and the touch area is at least 48 px', async () => {
    renderBoard(null);
    await screen.findByText('top-medium');
    const look = () =>
      MODES.map((m) => {
        const s = modeTab(m).style;
        return [s.height, s.fontWeight, s.fontSize, s.padding, s.border].join('|');
      });
    const before = look();
    expect(new Set(before).size).toBe(1);
    await act(async () => {
      fireEvent.click(modeTab('easy'));
    });
    expect(look()).toEqual(before);
    const tab = modeTab('easy');
    const hit = tab.querySelector<HTMLElement>("span[aria-hidden='true']");
    expect(hit?.style.position).toBe('absolute');
    expect(parseFloat(tab.style.height) + 2 * Math.abs(parseFloat(hit?.style.top ?? '0'))).toBeGreaterThanOrEqual(48);
  });
});
