import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DUEL_TIERS, DUEL_TIER_WINS, type DuelRankResponse, type DuelTier } from '@bcq/shared';

const gets: string[] = [];
let promoted: DuelTier | null = null;

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string): Promise<DuelRankResponse> => {
        gets.push(path);
        return {
          season: null,
          wins: 30,
          tier: 'tree',
          next: null,
          tiers: DUEL_TIERS.map((tier, i) => ({ tier, wins: DUEL_TIER_WINS[i] })),
          promoted_to: promoted,
        };
      }),
    },
  };
});

vi.mock('react-i18next', async (importOriginal) => {
  const real = await importOriginal<typeof import('react-i18next')>();
  const t = (key: string, vars?: Record<string, unknown>) => (vars ? `${key}:${Object.values(vars).join('/')}` : key);
  return { ...real, useTranslation: () => ({ t }) };
});

const { RankUp } = await import('./RankUp');

const open = (matchId = 7) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <RankUp matchId={matchId} />
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  gets.length = 0;
  promoted = null;
  sessionStorage.clear();
});
afterEach(cleanup);

describe('RankUp', () => {
  it('announces the tier this match reached, and closing it shows the result', async () => {
    promoted = 'tree';
    open();
    await screen.findByRole('dialog', { name: 'duelrank_tier_tree' });
    expect(gets).toEqual(['/me/duel-rank?match=7']);
    expect(screen.getByText('duelrank_up')).toBeTruthy();
    expect(screen.getByText('duelrank_up_wins:30')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'duelrank_up_see_ranks' }).getAttribute('href')).toBe('/duel/ranking');
    fireEvent.click(screen.getByRole('button', { name: 'duelrank_up_see_result' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('the first tier has its own words', async () => {
    promoted = 'seed';
    open();
    await screen.findByText('duelrank_up_first');
  });

  it('is shown once for a match', async () => {
    promoted = 'tree';
    open();
    await screen.findByRole('dialog');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    cleanup();
    gets.length = 0;
    open();
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(gets).toEqual([]);
  });

  it('stays away when the match reached no tier', async () => {
    open();
    await waitFor(() => expect(gets).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
