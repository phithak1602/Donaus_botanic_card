// REST contract, back office AdminDashboard (/admin), AdminFinance (/admin/finance), AdminSettings (/admin/settings).
// docs/02 rows AdminDashboard / AdminFinance / AdminSettings, docs/08, 04 §5 §7. Thai only (back office).
// Staff session (bcq_staff). Dashboard, players, settings: admin + staff (staff: no money, own settings keys). Finance: admin only
// (403 ADMIN_ONLY for staff). Money in THB, dates YYYY-MM-DD = Bangkok calendar days, times ISO UTC.
// Phone numbers never leave the server unmasked (09 PDPA): "08x-xxx-4521".
import type { AgeGroup, GameId, Mode, OrderKind } from './types';
import type { OrderStatus, PayMethod } from './api';

// ── dashboard ──────────────────────────────────────────────────────────────────────────────

export type DashStationStatus = 'ok' | 'busy' | 'camera' | 'forced' | 'closed';

export interface AdminDashStation {
  id: number;
  /** house name (Thai) */
  name: string;
  game: GameId;
  active: boolean;
  closed_reason: string | null;
  force_fallback: boolean;
  /** players holding an unexpired check-in token here */
  now: number;
  /** check-ins today */
  checkins_today: number;
  /** plays today / of them on the fallback game */
  plays_today: number;
  fallback_plays_today: number;
  status: DashStationStatus;
}

export interface AdminCameraAlert {
  station_id: number;
  name: string;
  plays_today: number;
  fallback_plays_today: number;
  /** fallback share of today's plays, 0–100 */
  pct: number;
}

export interface AdminDashShop {
  id: number;
  name: string;
  kind: 'drink' | 'food' | 'souvenir' | 'plants' | 'other';
  active: boolean;
  /** active shop staff accounts */
  staff: number;
  /** redemptions confirmed today */
  count: number;
  discount_baht: number;
  gp: number;
}

/** GET /admin/dashboard */
export interface AdminDashboard {
  date: string;
  generated_at: string;
  players: { total: number; solo: number; team: number; school: number };
  /** null for role staff (no finance) */
  sales: { amount: number; refunded: number; net: number; orders: number; seats: number } | null;
  discounts: { baht: number; gp: number; count: number };
  /** runs bought today that passed all stations; avg = first check-in → 10th station (minutes) */
  completion: { runs: number; completed: number; pct: number | null; avg_minutes: number | null };
  stations: AdminDashStation[];
  /** settings.admin: busy threshold and the full width of the density bar */
  busy_players: number;
  bar_max_players: number;
  alerts: {
    camera: AdminCameraAlert[];
    review_plays: number;
    reported_names: number;
    /** null for role staff */
    refund_candidates: number | null;
    pending_orders: number | null;
  };
  shops: AdminDashShop[];
  today: AdminDashToday;
  hourly: { hour: number; n: number }[];
}

export interface AdminDashToday {
  started: number;
  playing: number;
  completed: number;
  stopped: number;
  score_total: number;
  reviews: number;
  avg_stars: number | null;
}

export type AdminTodayStatus = 'playing' | 'completed' | 'stopped';

export interface AdminTodayPlayer {
  run_id: number;
  nickname: string;
  group_name: string | null;
  started_at: string;
  stations: number;
  score: number;
  status: AdminTodayStatus;
}

export interface AdminTodayPlayers {
  rows: AdminTodayPlayer[];
  next: number | null;
}

// ── finance ────────────────────────────────────────────────────────────────────────────────

/** ?from=YYYY-MM-DD&to=YYYY-MM-DD (inclusive, Bangkok days, at most 92 days; default today) */
export interface FinanceRange {
  from: string;
  to: string;
}

/** GET /admin/finance/summary?from&to · reports never count pending (or failed) orders as sales */
export interface FinanceSummary extends FinanceRange {
  /** paid orders by paid_at in the range (invoices count when marked paid) */
  sales: { amount: number; orders: number; seats: number };
  refunds: { count: number; amount: number };
  discounts: { baht: number; gp: number; count: number };
  /** unpaid now (not range-bound): PromptPay/card checkouts still open + school invoices not paid yet */
  awaiting: { count: number; amount: number; methods: PayMethod[]; overdue_invoices: number };
}

export interface AdminOrderRow {
  id: number;
  order_code: string;
  created_at: string;
  paid_at: string | null;
  buyer: { id: number; nickname: string; phone_masked: string };
  /** school org / team name */
  group_name: string | null;
  kind: OrderKind;
  age_price: 'adult' | 'child' | 'group';
  mode: Mode;
  seats: number;
  price_each: number;
  amount: number;
  refunded_amount: number;
  method: PayMethod;
  status: OrderStatus;
  /** what AdminFinance may do now */
  can_refund_full: boolean;
  /** unused group seats that can be refunded one by one */
  refundable_seats: number;
  /** school invoice not paid yet (status invoiced) */
  invoice_due: string | null;
  invoice_overdue: boolean;
}

export type OrderFilter = 'all' | 'paid' | 'awaiting' | 'refunded' | 'failed';

/** GET /admin/orders?from&to&status=all|paid|awaiting|refunded|failed&q=&page=1&per_page=50 (newest first) */
export interface AdminOrdersPage extends FinanceRange {
  rows: AdminOrderRow[];
  page: number;
  per_page: number;
  total: number;
}

export interface AdminRunBrief {
  id: number;
  user_id: number;
  nickname: string;
  status: 'active' | 'completed' | 'expired' | 'refunded';
  is_buyer: boolean;
  stations_checked_in: number;
}

export interface AdminRefundRow {
  id: number;
  order_id: number;
  order_code: string;
  buyer_nickname: string;
  kind: 'full' | 'seats';
  seats: number;
  amount: number;
  reason: string;
  outage: boolean;
  gp_reversed: number;
  provider: string;
  refund_ref: string | null;
  staff_name: string;
  created_at: string;
}

/** GET /admin/orders/:id */
export interface AdminOrderDetail extends AdminOrderRow {
  invoice: { org?: string; tax_id?: string; email?: string; due_date?: string } | null;
  gateway_ref: string | null;
  group: { id: number; join_code: string; seats: number; members: number; expires_at: string } | null;
  runs: AdminRunBrief[];
  refunds: AdminRefundRow[];
  /** payment_events of the order, newest first (type + time only) */
  events: { type: string; provider: string; at: string }[];
}

/**
 * POST /admin/orders/:id/refund (admin) → AdminRefundResult
 * full : every run of the order → refunded, the group closes; allowed while no run of the order has checked in
 *        (04 §7), or with outage=true ("ระบบล่มจนเล่นไม่ได้").
 * seats: `seats` unused group seats (seats − members), the group keeps the rest.
 * Money goes back through the payment provider (invoice orders: no money moved, the invoice shrinks).
 * GP earned in refunded runs (check-in, plays, run bonuses) is taken back in the same transaction (ledger
 * staff_adjust, ref_type 'refund'), never below a balance of 0. Audited.
 * 409 NOT_REFUNDABLE (status), ALREADY_CHECKED_IN (full without outage), NO_UNUSED_SEATS / SEATS_OUT_OF_RANGE,
 * 502 PAYMENT_GATEWAY_ERROR (nothing changed).
 */
export interface AdminRefundRequest {
  kind: 'full' | 'seats';
  seats?: number;
  reason: string;
  outage?: boolean;
}
export interface AdminRefundResult {
  refund: AdminRefundRow;
  order: AdminOrderDetail;
}

/** POST /admin/orders/:id/invoice-paid {reference?} (admin) · school invoice received → status paid */
export interface AdminInvoicePaidRequest {
  reference?: string;
}

/** GET /admin/refunds?from&to (newest first) */
export interface AdminRefundsPage extends FinanceRange {
  rows: AdminRefundRow[];
}

/**
 * GET /admin/refunds/candidates · paid runs that cannot be used and nobody checked in with: a second paid order of the
 * same buyer on the same day, or a payment that arrived after the park closed (DECISIONS "ซื้อหลังสวนปิด").
 */
export interface AdminRefundCandidate {
  order: AdminOrderRow;
  why: 'duplicate' | 'after_close';
}

// ── players ────────────────────────────────────────────────────────────────────────────────

export interface AdminPlayerRow {
  id: number;
  nickname: string;
  nickname_status: 'ok' | 'reported' | 'replaced';
  phone_masked: string;
  age_group: AgeGroup;
  created_at: string;
  /** runs bought (not refunded) */
  runs: number;
  gp: number;
}

export type AdminPlayersScope = 'today' | 'all';

export interface AdminPlayerListRow extends AdminPlayerRow {
  last_play_at: string | null;
  phone_players: number;
}

export interface AdminPlayersPage {
  scope: AdminPlayersScope;
  q: string;
  page: number;
  per_page: number;
  total: number;
  gp_adjust_max: number;
  rows: AdminPlayerListRow[];
}

export interface AdminPlayersSummary {
  total: number;
  new_today: number;
  new_yesterday: number;
  under15: number;
  gp_unused: number;
  temp_codes: number;
}

export interface AdminLedgerLine {
  id: number;
  delta: number;
  reason: string;
  note: string | null;
  staff_name: string | null;
  created_at: string;
}

/** GET /admin/players/:id */
export interface AdminPlayerDetail extends AdminPlayerRow {
  deleted: boolean;
  ledger: AdminLedgerLine[];
  orders: AdminOrderRow[];
}

/**
 * POST /admin/players/:id/gp-adjust {delta, reason} → AdminGpAdjustResult
 * delta: non-zero integer, |delta| ≤ settings.admin.gp_adjust_max; reason required (3–255 chars).
 * One gp_ledger row (staff_adjust, staff_id, note = reason) + audit_log in one transaction.
 * 409 GP_NOT_ENOUGH when a minus would take the balance below 0; 404 PLAYER_NOT_FOUND (deleted too).
 */
export interface AdminGpAdjustRequest {
  delta: number;
  reason: string;
}
export interface AdminGpAdjustResult {
  player: AdminPlayerRow;
  ledger_id: number;
}

/** GET /admin/names/reported · pending name reports (decisions are made in AdminReview) */
export interface AdminReportedName {
  kind: 'user' | 'group';
  id: number;
  name: string;
  reports: number;
  reason: string | null;
  first_at: string;
}

// ── CSV ────────────────────────────────────────────────────────────────────────────────────

/**
 * GET /admin/export/<type>.csv?from&to (admin) · UTF-8 with BOM, Thai headers, cells starting = + - @ defused.
 * orders | refunds | gp-adjust | shops (redemptions per shop)
 */
export type AdminCsvType = 'orders' | 'refunds' | 'gp-adjust' | 'shops';

// ── settings ───────────────────────────────────────────────────────────────────────────────

export interface AdminSettingMeta {
  key: string;
  note: string | null;
  updated_at: string;
  updated_by: string | null;
  /** the page has a form for it (others are edited only through the API) */
  editable: boolean;
}

/** GET /admin/settings (staff: only the keys of their page) */
export interface AdminSettingsResponse {
  values: Record<string, unknown>;
  meta: AdminSettingMeta[];
}

/**
 * PUT /admin/settings (staff: only the keys of their page) {changes: {key: value}, note?} → AdminSettingsResponse
 * Every value is checked against the shape of its key (zod for the known keys; others must keep the shape of the
 * stored value). All or nothing in one transaction: settings + one settings_history row per changed key + audit_log,
 * then the server's settings cache is reloaded. 400 SETTINGS_INVALID {key, issues} · 404 SETTING_NOT_FOUND.
 */
export interface AdminSettingsUpdate {
  changes: Record<string, unknown>;
  note?: string;
}

export interface AdminSettingsHistoryRow {
  id: number;
  key: string;
  old_value: unknown;
  new_value: unknown;
  updated_by: string | null;
  updated_at: string;
}

/** GET /admin/settings/history?key=&page=1&per_page=50 (admin, newest first) */
export interface AdminSettingsHistory {
  rows: AdminSettingsHistoryRow[];
  page: number;
  per_page: number;
  total: number;
}

/** POST /admin/stations/qr-print/printed {} (any staff) · writes the qr_print audit row when a sheet is printed */
export type QrPrintedRequest = Record<string, never>;
