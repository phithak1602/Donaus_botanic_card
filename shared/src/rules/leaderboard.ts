import type { AtkTable, CardKind, Mode } from '../types';
import { maxAtk } from './atk';

/** How many cards of each kind count toward a run score (9 hero + up to 3 explorer). */
export const RUN_SCORE_SLOTS = { hero: 9, explorer: 3 } as const;

export const RUN_SCORE_FULL: Record<Mode, number> = { easy: 8000, medium: 9000, hard: 10000 };
export const RUN_SCORE_STEP = 10;

const toScoreStep = (n: number) => Math.round(n / RUN_SCORE_STEP) * RUN_SCORE_STEP;

export interface RunCard {
  kind: CardKind;
  atk: number | null;
  stationId?: number | null;
}

/** Run score = ATK of duel-able cards earned in the run, on the 0..RUN_SCORE_FULL scale of the mode; station 6 (heritage, no ATK) never counts. */
export function runScore(cards: RunCard[], mode: Mode, table: AtkTable): number {
  const hero = cards
    .filter((c) => c.kind === 'hero' && c.atk != null)
    .map((c) => c.atk as number)
    .sort((a, b) => b - a)
    .slice(0, RUN_SCORE_SLOTS.hero);
  const explorer = cards
    .filter((c) => c.kind === 'explorer' && c.atk != null)
    .map((c) => c.atk as number)
    .sort((a, b) => b - a)
    .slice(0, RUN_SCORE_SLOTS.explorer);
  const sum = [...hero, ...explorer].reduce((n, a) => n + a, 0);
  const top = (RUN_SCORE_SLOTS.hero + RUN_SCORE_SLOTS.explorer) * maxAtk(mode, table);
  if (!(top > 0)) return 0;
  return toScoreStep((Math.min(sum, top) * RUN_SCORE_FULL[mode]) / top);
}

/** Score of a run with 12 cards at the mode's top ATK. */
export function runScoreCap(mode: Mode): number {
  return RUN_SCORE_FULL[mode];
}

export interface GroupMemberScore {
  score: number;
  /** false = host/teacher who does not play: left out of the average */
  plays: boolean;
}

/** Group score = mean run score of every registered playing member (unfinished members count as they are). */
export function groupAverage(members: GroupMemberScore[]): number {
  const playing = members.filter((m) => m.plays);
  if (!playing.length) return 0;
  return toScoreStep(playing.reduce((n, m) => n + m.score, 0) / playing.length);
}

export interface BoardRow {
  entityId: number;
  userId?: number | null;
  displayName: string;
  score: number;
  mode: Mode;
  completedAt: string | Date | null;
  hidden?: boolean;
  flagged?: boolean;
}

const t = (d: string | Date | null) => (d == null ? Number.POSITIVE_INFINITY : new Date(d).getTime());

/** Higher score first; equal score → whoever finished all 10 stations first ranks higher. */
export function compareRows(a: BoardRow, b: BoardRow): number {
  if (b.score !== a.score) return b.score - a.score;
  return t(a.completedAt) - t(b.completedAt);
}

/**
 * Build a ranked board of one mode (owner 2026-12-15: easy / medium / hard never share a board).
 * Rows of other modes are dropped before anything else, so a solo board keeps each player's best run of that mode.
 * Hidden (reported name under review) and flagged (unreviewed suspicious) rows are left out.
 */
export function rankBoard(rows: BoardRow[], opts: { solo: boolean; mode: Mode; limit?: number }) {
  let list = rows.filter((r) => r.mode === opts.mode && !r.hidden && !r.flagged);
  if (opts.solo) {
    const best = new Map<number, BoardRow>();
    for (const r of list) {
      const key = r.userId ?? r.entityId;
      const cur = best.get(key);
      if (!cur || compareRows(r, cur) < 0) best.set(key, r);
    }
    list = [...best.values()];
  }
  list.sort(compareRows);
  const ranked = list.map((r, i) => ({ ...r, rank: i + 1 }));
  return opts.limit ? ranked.slice(0, opts.limit) : ranked;
}
