// REST contract, back office AdminReview (/admin/review · docs/02 row AdminReview, docs/08, 04 §6 §10).
// Two queues: flagged plays held off the leaderboard (confirm = counts again, void = the result no longer counts)
// and reported nicknames / team-school names hidden from the boards (keep = shown again, replace = random name).
// Staff session (bcq_staff); both roles (admin + staff) may review. Every decision is audited with the reviewer.
import type { AgeGroup, Mode, Tier } from './types';

/** Pending items per queue (badge of the "ตรวจสอบ" menu item = plays + names). */
export interface AdminReviewCounts {
  plays: number;
  names: number;
}

export interface ReviewPaging {
  page: number;
  per_page: number;
  total: number;
}

// ── flagged plays ───────────────────────────────────────────────────────────────────────────

/** plausibility flag codes (shared rules/play.ts plausibilityFlags); unknown codes may appear (shown as-is) */
export type PlayFlagCode = 'too_fast' | 'too_long' | 'tap_rate' | 'over_max';

export interface AdminReviewPlay {
  id: number;
  /** pending = waiting; confirmed = counted; voided = the result does not count */
  status: 'pending' | 'confirmed' | 'voided';
  player: {
    id: number;
    nickname: string;
    age_group: AgeGroup;
    /** nickname_status: the name itself may also be under review */
    nickname_status: 'ok' | 'reported' | 'replaced';
  };
  run: {
    id: number;
    mode: Mode;
    /** Bangkok date the run was bought (YYYY-MM-DD) */
    play_date: string;
    /** run score now (counts this play unless voided) */
    run_score: number;
    /** run score without this play (what voiding leaves on the board) */
    run_score_without: number;
    /** team / school run */
    group: { id: number; kind: 'team' | 'school'; name: string } | null;
  };
  /** station plays; null for explorer plays */
  station_id: number | null;
  /** explorer plays (outdoor magnifier spot E1–E3) */
  spot: { id: number; code: string } | null;
  game_type: string;
  is_fallback: boolean;
  /** what the game reported (raw score) */
  raw_score: number;
  step: number;
  atk: number | null;
  tier: Tier;
  /** GP this play paid when it was played (a void takes it back with a ledger row; this value stays) */
  gp_awarded: number;
  duration_ms: number;
  /** split plays.flag_reason */
  flags: string[];
  /** numbers of the events digest (client_play_id left out), e.g. { taps: 120, maxTapsPerSecond: 40 } */
  digest: Record<string, number>;
  /** time limit of the game at that difficulty (s), when it has one */
  limit_seconds: number | null;
  /** highest raw score the game can report at that difficulty, when it has one */
  theoretical_max: number | null;
  /** ISO UTC */
  created_at: string;
  /** Bangkok date + time of the play (YYYY-MM-DD, HH:mm) */
  created_date: string;
  created_time: string;
}

/** GET /admin/review/plays?page=1&per_page=20 (waiting for a decision, oldest first) */
export interface AdminReviewPlaysResponse {
  items: AdminReviewPlay[];
  paging: ReviewPaging;
  counts: AdminReviewCounts;
}

/** POST /admin/review/plays/:id */
export interface AdminReviewPlayDecision {
  decision: 'ok' | 'void';
  /** reviewer note, ≤ 255 chars (kept in the audit log; the ledger note of a void) */
  note?: string | null;
}

export interface AdminReviewPlayResult {
  ok: true;
  id: number;
  status: 'confirmed' | 'voided';
  /** run score after the decision */
  run_score: number;
  /** void: GP taken back with new gp_ledger rows (play GP + run bonuses no longer due) */
  gp_reversed: number;
  /** void: GP that could not be taken back because the balance would go below 0 */
  gp_uncollected: number;
  /** void: run bonuses taken back */
  bonuses_reversed: ('complete_bonus' | 'perfect_bonus')[];
  /** void: the card after the roll-back (previous best result, else step 0); null = card unchanged */
  card: { id: number; step: number | null; atk: number | null; tier: Tier | null } | null;
  counts: AdminReviewCounts;
}
/**
 * ok   → review_status 'confirmed': the run counts on the leaderboard again (nothing else changes).
 * void → review_status 'voided', in one transaction: the play no longer counts (run score, stations passed,
 *        best step); its GP is taken back with a new ledger row (staff_adjust, ref_type 'play_void'); run bonuses
 *        that are no longer due are taken back (ref_type 'void_complete_bonus' / 'void_perfect_bonus'); the card
 *        made by this play falls back to the best other result (or step 0). Reversals never take the balance below 0.
 * Errors: NO_SESSION (401) · PLAY_NOT_FOUND (404) · ALREADY_REVIEWED (409) · VALIDATION (400)
 */

// ── reported names ──────────────────────────────────────────────────────────────────────────

export type ReviewNameKind = 'user' | 'group';

export interface AdminReviewName {
  kind: ReviewNameKind;
  /** users.id or player_groups.id */
  id: number;
  /** current name */
  name: string;
  /** group rows: team or school */
  group_kind: 'team' | 'school' | null;
  /** player rows: age group (under 15 → nickname only, PDPA) */
  age_group: AgeGroup | null;
  status: 'ok' | 'reported' | 'replaced';
  /** reports in this item */
  reports: number;
  /** distinct players who reported (names are never shown) */
  reporters: number;
  /** distinct non-empty reasons the players typed (first 5) */
  reasons: string[];
  /** ISO UTC + Bangkok date/time of the first and the last report */
  first_report_at: string;
  last_report_at: string;
  last_report_date: string;
  last_report_time: string;
}

/** GET /admin/review/names?page=1&per_page=20 (waiting for a decision, oldest first) */
export interface AdminReviewNamesResponse {
  items: AdminReviewName[];
  paging: ReviewPaging;
  counts: AdminReviewCounts;
}

/** POST /admin/review/names/:kind/:id  (kind = user | group) */
export interface AdminReviewNameDecision {
  decision: 'keep' | 'replace';
  name?: string;
  note?: string | null;
}

export interface AdminReviewNameResult {
  ok: true;
  kind: ReviewNameKind;
  id: number;
  status: 'ok' | 'replaced';
  /** the name now shown (the random one after replace) */
  name: string;
  old_name: string;
  /** reports closed by this decision */
  reports: number;
  counts: AdminReviewCounts;
}
/**
 * keep    → nickname_status / name_status 'ok', pending reports 'kept' (the name shows on the boards again).
 * replace → a random safe name (settings.nickname_words {adj[], noun[]} when present, else the built-in word list of
 *           shared randomNickname; teams "ทีม…", schools "กลุ่ม…"), status 'replaced', pending reports 'replaced'.
 *           `name` must be one GET /admin/review/names/suggest can return for that kind (left out = the server picks).
 *           A player (never a team or school) is told once in the game: Me.rename_notice.
 * Errors: NO_SESSION (401) · NAME_NOT_FOUND (404) · NOTHING_PENDING (409) · NAME_NOT_SUGGESTED (400) · VALIDATION (400)
 */

export type ReviewSuggestKind = 'user' | 'team' | 'school';

export interface AdminReviewSuggestion {
  name: string;
}

export interface AdminReviewSummary {
  waiting: number;
  oldest: { kind: 'play' | ReviewNameKind; name: string; at: string } | null;
  done_today: number;
}

export interface AdminReviewDoneItem {
  id: number;
  kind: 'play' | ReviewNameKind;
  decision: 'ok' | 'void' | 'keep' | 'replace';
  name: string;
  old_name: string | null;
  station_id: number | null;
  flags: string[];
  reasons: string[];
  note: string | null;
  by: string | null;
  at: string;
}

export interface AdminReviewDoneResponse {
  items: AdminReviewDoneItem[];
  paging: ReviewPaging;
}

/** GET /admin/review/counts (menu badge) */
export type AdminReviewCountsResponse = AdminReviewCounts;
