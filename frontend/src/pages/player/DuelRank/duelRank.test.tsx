import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DUEL_TIERS, DUEL_TIER_WINS, duelTierOf, nextDuelTier, type DuelRankResponse } from '@bcq/shared';

let wins = 0;
let fail = false;

const answer = (): DuelRankResponse => ({
  season: { id: 1, name: { th: 'ฤดูกาลที่ 1' } },
  wins,
  tier: duelTierOf(wins, DUEL_TIER_WINS),
  next: nextDuelTier(wins, DUEL_TIER_WINS),
  tiers: DUEL_TIERS.map((tier, i) => ({ tier, wins: DUEL_TIER_WINS[i] })),
  promoted_to: null,
});

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async () => {
        if (fail) throw new Error('down');
        return answer();
      }),
    },
  };
});

vi.mock('react-i18next', async (importOriginal) => {
  const real = await importOriginal<typeof import('react-i18next')>();
  const t = (key: string, vars?: Record<string, unknown>) => (vars ? `${key}:${Object.values(vars).join('/')}` : key);
  return { ...real, useTranslation: () => ({ t }) };
});

const { default: DuelRank } = await import('./index');

const open = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <DuelRank />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const steps = () => screen.getAllByRole('listitem').map((li) => li.textContent);

beforeEach(() => {
  wins = 0;
  fail = false;
});
afterEach(cleanup);

describe('DuelRank', () => {
  it('shows my tier, my wins and how many wins are left to the next one', async () => {
    wins = 18;
    open();
    await screen.findByRole('heading', { level: 2, name: 'duelrank_tier_bush' });
    expect(screen.getByText('duelrank_season_wins:18')).toBeTruthy();
    expect(screen.getByText('duelrank_to_next:12/duelrank_tier_tree')).toBeTruthy();
    const bar = screen.getByRole('progressbar');
    expect([bar.getAttribute('aria-valuenow'), bar.getAttribute('aria-valuemax')]).toEqual(['18', '30']);
    expect(steps()).toEqual([
      'duelrank_tier_seedduelrank_step_done',
      'duelrank_tier_sproutduelrank_step_done',
      'duelrank_tier_bushduelrank_step_now',
      'duelrank_tier_treeduelrank_step_wins:30',
      'duelrank_tier_kingduelrank_step_wins:60',
    ]);
  });

  it('a player without a win sees the first step to take', async () => {
    open();
    await screen.findByRole('heading', { level: 2, name: 'duelrank_no_tier' });
    expect(screen.getByText('duelrank_to_next:1/duelrank_tier_seed')).toBeTruthy();
  });

  it('the top tier has nothing left to climb', async () => {
    wins = 73;
    open();
    await screen.findByRole('heading', { level: 2, name: 'duelrank_tier_king' });
    expect(screen.getByText('duelrank_top')).toBeTruthy();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('60');
  });

  it('offers a retry after an error', async () => {
    fail = true;
    open();
    const retry = await screen.findByRole('button', { name: 'common_try_again' });
    fail = false;
    wins = 5;
    fireEvent.click(retry);
    await screen.findByRole('heading', { level: 2, name: 'duelrank_tier_sprout' });
  });
});
