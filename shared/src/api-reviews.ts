import type { GameId } from './types';

export interface RunReviewStation {
  id: number;
  game: GameId;
}

export interface RunReviewState {
  can_review: boolean;
  reviewed: boolean;
  gp: number;
  stations: RunReviewStation[];
}

export interface RunReviewRequest {
  stars: number;
  fav_station_id: number | null;
  comment: string | null;
}

export interface RunReviewResult {
  gp_added: number;
  balance: number;
}

export type FeedbackDays = 1 | 7 | 30;
export type FeedbackFilter = 'all' | 'text' | 'low';

export interface AdminFeedbackSummary {
  from: string;
  to: string;
  reviews: number;
  finished_runs: number;
  avg_stars: number | null;
  stars: number[];
  fav: { station_id: number; name: string; n: number }[];
}

export interface AdminFeedbackComment {
  run_id: number;
  nickname: string;
  stars: number;
  fav_station: string | null;
  stations: number;
  comment: string | null;
  created_at: string;
}

export interface AdminFeedbackComments {
  rows: AdminFeedbackComment[];
  counts: { all: number; text: number; low: number };
  next: number | null;
}
