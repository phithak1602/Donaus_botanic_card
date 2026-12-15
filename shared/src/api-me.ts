// REST contract: the player's own area (Profile /me, RunHistory /me/runs, Settings /me/settings) and the legal
// documents (Legal /legal/:doc). docs/07-api.md: GET /me/runs, GET /me/runs/:id/receipt.pdf, PATCH /me, DELETE /me.
// PATCH /me + DELETE /me + GET /me (Me, UpdateMeRequest, PlayerPrefs) are in api.ts.
import type { I18nText, Lang, Mode, OrderKind } from './types';
import type { OrderStatus, RunStatus } from './api';

// ── GET /me/runs ─────────────────────────────────────────────────────────────────────────────
export interface MyRunItem {
  /** runs.id (RunComplete: /run/complete?run=<id>) */
  id: number;
  /** Bangkok date the run was bought (YYYY-MM-DD) */
  play_date: string;
  mode: Mode;
  /** how the run was bought: solo, or a seat of a team / school */
  kind: OrderKind;
  status: RunStatus;
  run_score: number;
  stations_done: number;
  stations_total: number;
  /** team / school name, null for solo */
  group_name: string | null;
  /** true = the player bought this order; false = joined someone else's team/school (the host or teacher paid) */
  is_buyer: boolean;
  /** buyer only (null for joiners) */
  order_code: string | null;
  /** what the buyer paid for the whole order (baht), null for joiners or while unpaid (school invoice) */
  amount_paid: number | null;
  /** buyer only */
  order_status: OrderStatus | null;
  /** API path of the receipt PDF (under /api), null when there is none (joiner, unpaid) */
  receipt_path: string | null;
}
export interface MyRunsResponse {
  items: MyRunItem[];
}

// ── GET /me/stats (Profile, RunHistory header) ───────────────────────────────────────────────
export interface MyStats {
  /** runs bought or joined (refunded runs left out) */
  runs: number;
  /** best run score so far, 0 when none */
  best_score: number;
  /** solo rank of the player's best run in the current season, on the board of that run's mode (each player's best run, flagged/hidden left out), null = not ranked */
  season_rank: number | null;
  /** distinct species held in the current season / species in the season (secret card left out) */
  cards: { owned: number; total: number };
  /** finished duels */
  duels: { won: number; lost: number; draw: number };
  gp_balance: number;
  /** team / school of the newest run, null when solo or no run */
  group_name: string | null;
}

// ── GET /legal/:doc?lang= (public) ───────────────────────────────────────────────────────────
export type LegalDocId = 'terms' | 'privacy';
export const LEGAL_DOCS: readonly LegalDocId[] = ['terms', 'privacy'];
export interface LegalDoc {
  doc: LegalDocId;
  /** language of title/body (the requested one, else the fallback language that has text) */
  lang: Lang;
  version: string;
  /** YYYY-MM-DD */
  effective_date: string;
  title: string;
  /** plain text; paragraphs separated by blank lines */
  body: string;
  /** true while the text is the shipped placeholder (waiting for the legal team, docs/11 C9) */
  placeholder: boolean;
}

/** settings.legal_docs (staff edit it; the migration ships placeholders). */
export interface LegalDocSetting {
  version: string;
  effective_date: string;
  placeholder?: boolean;
  title: I18nText;
  body: I18nText;
}
export type LegalDocsSetting = Record<LegalDocId, LegalDocSetting>;

/** settings.receipt: who issues the receipt PDF and how VAT is shown (docs/11 C2: tax rules still to be confirmed). */
export interface ReceiptSetting {
  issuer_name: string;
  issuer_address: string;
  /** 13-digit tax id, '' = not printed */
  issuer_tax_id: string;
  /** false = the receipt says it is not a tax invoice */
  vat_registered: boolean;
  /** % included in the price when vat_registered */
  vat_rate_pct: number;
  /** extra line at the bottom, '' = none */
  footer_note: string;
  /** true while issuer details are the shipped placeholder: the PDF prints a "waiting for finance" line */
  placeholder?: boolean;
}

export type MeErrorCode = 'RUN_NOT_FOUND' | 'RECEIPT_NOT_FOUND' | 'LEGAL_DOC_NOT_FOUND';
