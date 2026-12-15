// REST contract, leaderboard (docs/07-api.md GET /leaderboard, POST /reports/nickname · 04 §6 · 02 Leaderboard).
import type { I18nText, Mode } from './types';

/** Board type: solo = every player's best run · team / school = one row per group (average of its playing members). */
export type BoardKind = 'solo' | 'team' | 'school';
/** today = runs bought today (Bangkok midnight) · season = runs of the season · all = every run. */
export type BoardPeriod = 'today' | 'season' | 'all';

export const BOARD_KINDS: readonly BoardKind[] = ['solo', 'team', 'school'];
export const BOARD_PERIODS: readonly BoardPeriod[] = ['today', 'season', 'all'];
/** rows returned per board (07: top 50 + my row) */
export const BOARD_TOP = 50;
export const DEFAULT_BOARD_MODE: Mode = 'medium';

/**
 * GET /leaderboard?kind=solo|team|school&period=today|season|all&mode=easy|medium|hard[&season=<id>] (also accepts type= for kind).
 * Every board is one mode (owner 2026-12-15): solo rows are runs of that mode, team / school rows are groups whose
 * play_mode is that mode. mode defaults to medium when left out.
 * Public; with a player cookie the rows of the player (or the player's group) carry is_me and `mine` is filled.
 * The board is cached ~30 s per (kind, period, mode, season, day); updated_at says when it was built.
 * Left out: runs with a play waiting for review (flagged), reported names (until staff review), deleted accounts,
 * refunded runs, rows with score 0. Names are nicknames / group names only (PDPA, 09).
 */
export interface LeaderboardRow {
  /** competition rank: rows with the same score and the same finish time share a rank */
  rank: number;
  /** nickname (solo) or group name */
  name: string;
  /** run score (solo) or the group average, from ATK — not GP (04 §6) */
  score: number;
  /** mode badge beside the name (easy ★ · medium ★★ · hard ★★★) */
  mode: Mode;
  is_me: boolean;
  /** report target: user id on solo rows, group id on team/school rows */
  user_id: number | null;
  group_id: number | null;
  /** school rows whose name appears more than once on the board: the Bangkok play date (YYYY-MM-DD), else null */
  date: string | null;
}

export interface LeaderboardMine {
  /** null when not on the board */
  rank: number | null;
  /** nickname or group name (the page shows "You" for solo) */
  name: string | null;
  score: number | null;
  mode: Mode | null;
  /** ranked · not_played (no run / group of this mode in the period, or score 0) · under_review (name reported or result flagged) */
  state: 'ranked' | 'not_played' | 'under_review';
  /** my group's play date when the school name repeats on the board (see LeaderboardRow.date) */
  date: string | null;
}

export interface LeaderboardResponse {
  kind: BoardKind;
  period: BoardPeriod;
  mode: Mode;
  /** the season of the season board (current season unless ?season=), null for other periods */
  season: { id: number; name: I18nText } | null;
  /** today's Bangkok date (YYYY-MM-DD) */
  today: string;
  /** top BOARD_TOP rows */
  rows: LeaderboardRow[];
  /** rows on the whole board */
  total: number;
  /** null without a player session */
  mine: LeaderboardMine | null;
  /** ISO time the board was computed */
  updated_at: string;
}
/** Errors: VALIDATION (bad kind/period/mode/season) · SEASON_NOT_FOUND (404) */

/** POST /reports/nickname (player session): report an improper nickname (user_id) or group name (group_id). */
export interface ReportNicknameRequest {
  user_id?: number;
  group_id?: number;
  /** optional free text, ≤ 160 chars */
  reason?: string;
}
export interface ReportNicknameResponse {
  ok: true;
  /** true = this reporter already reported this name today (Bangkok); nothing new was stored */
  already: boolean;
}
/**
 * The name is hidden from every board at once (users.nickname_status / player_groups.name_status = 'reported')
 * until staff review the name_reports row (AdminReview: keep → 'ok', replace → random name, status 'replaced').
 * Errors: VALIDATION (exactly one of user_id / group_id) · NO_SESSION (401) · REPORT_TARGET_NOT_FOUND (404)
 * · REPORT_SELF (400, own nickname or own group) · RATE_LIMITED (429)
 */
