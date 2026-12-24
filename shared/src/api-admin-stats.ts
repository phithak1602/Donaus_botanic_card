import type { GameId, Mode } from './types';

export interface AdminStatsStation {
  id: number;
  name: string;
  game: GameId;
  players: number;
  now: number;
  avg_step: number | null;
  plays: number;
  fallback_pct: number;
  busy: boolean;
  camera: boolean;
}

export interface AdminStats {
  from: string;
  to: string;
  generated_at: string;
  season_start: string | null;
  played_days: string[];
  days: { date: string; players: number }[];
  hours: { hour: number; runs: number }[];
  stations: AdminStatsStation[];
}

export interface AdminRankingRow {
  rank: number;
  user_id: number;
  nickname: string;
  phone_masked: string;
  score: number;
  play_date: string;
  completed: boolean;
  stations_played: number;
}

export interface AdminRanking {
  mode: Mode;
  season: number | null;
  seasons: { id: number; name_th: string }[];
  rows: AdminRankingRow[];
  total: number;
  held: number;
  page: number;
  per_page: number;
  stations_total: number;
  generated_at: string;
}
