import type { DuelTier, NextDuelTier } from './rules/duel-tier';
import type { I18nText } from './types';

export type DuelBoardPeriod = 'season' | 'all';
export const DUEL_BOARD_PERIODS: readonly DuelBoardPeriod[] = ['season', 'all'];

export interface DuelBoardRow {
  rank: number;
  name: string;
  wins: number;
  losses: number;
  tier: DuelTier | null;
  is_me: boolean;
  user_id: number;
}

export interface DuelBoardMine {
  rank: number | null;
  wins: number;
  losses: number;
  tier: DuelTier | null;
  state: 'ranked' | 'no_wins' | 'under_review';
}

export interface DuelBoardResponse {
  period: DuelBoardPeriod;
  season: { id: number; name: I18nText } | null;
  rows: DuelBoardRow[];
  total: number;
  mine: DuelBoardMine | null;
  updated_at: string;
}

export interface DuelRankResponse {
  season: { id: number; name: I18nText } | null;
  wins: number;
  tier: DuelTier | null;
  next: NextDuelTier | null;
  tiers: { tier: DuelTier; wins: number }[];
  promoted_to: DuelTier | null;
}
