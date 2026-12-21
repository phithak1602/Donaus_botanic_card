import type { GameId } from './types';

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
