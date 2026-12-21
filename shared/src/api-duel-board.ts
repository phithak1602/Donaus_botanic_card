import type { I18nText } from './types';

export type DuelBoardPeriod = 'season' | 'all';
export const DUEL_BOARD_PERIODS: readonly DuelBoardPeriod[] = ['season', 'all'];

export interface DuelBoardRow {
  rank: number;
  name: string;
  wins: number;
  losses: number;
  is_me: boolean;
  user_id: number;
}

export interface DuelBoardMine {
  rank: number | null;
  wins: number;
  losses: number;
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
