// REST contract shared by server and web (docs/07-api.md). Phase 1: auth, players, orders, groups, current run.
import type { AgeGroup, Lang, Mode, OrderKind } from './types';
import type { RunStationProgress } from './api-walk';

// ── auth ───────────────────────────────────────────────────────────────────────────────────
export interface OtpRequest {
  phone: string;
}
export interface OtpResponse {
  sent: true;
  /** seconds until the code expires */
  expires_in: number;
  /** seconds before another code can be asked for this phone */
  resend_in: number;
  /** only with SMS_PROVIDER=mock outside production (dev + tests) */
  dev_code?: string;
}

/** login = sign in an existing player · register = add a new player to this phone (Register page) */
export interface VerifyRequest {
  phone: string;
  code: string;
  intent: 'login' | 'register';
}
export interface PlayerChoice {
  id: number;
  nickname: string;
  age_group: AgeGroup;
  /** stations passed in today's active run, null = no run today */
  run_today: { done: number; total: number } | null;
  cards: number;
}
/**
 * session = signed in (cookie bcq_player set) · choose = several players on this phone (LoginPick)
 * new = no player yet / register intent. choose + new set the 10-minute cookie bcq_pending.
 */
export type VerifyResponse =
  | { kind: 'session'; player: Me }
  | { kind: 'choose'; players: PlayerChoice[]; can_add: boolean }
  | { kind: 'new'; existing: number }
  | { kind: 'set_pin' };

/** sign up: set the PIN of a new phone (or the family PIN of a phone that has players, to add one) */
export interface PinRegisterRequest {
  phone: string;
  pin: string;
}
/** sign in with the phone's PIN, or with a temporary code from staff (answers set_pin) */
export interface PinVerifyRequest {
  phone: string;
  pin: string;
  intent: 'login' | 'register';
}
/** after a temporary code: the new PIN of the phone */
export interface PinSetRequest {
  pin: string;
}
/** POST /me/pin: current_pin is left out only by an account that has no PIN yet */
export interface SetMyPinRequest {
  current_pin?: string;
  pin: string;
}
/** GET /admin/phone-pins?phone= (staff): one phone, never a list of every player */
export interface AdminPlayerLookup {
  phone_masked: string;
  pin: 'set' | 'none' | 'locked';
  locked_until: string | null;
  players: { nickname: string; age_group: AgeGroup; created_at: string; cards: number }[];
}
/** POST /admin/phone-pins/reset: the code is shown once; cleared = phone had no player, its PIN row was removed */
export interface AdminPinResetResponse {
  temp_code: string | null;
  expires_at: string | null;
  cleared: boolean;
}

export interface SelectPlayerRequest {
  player_id: number;
}

export interface PlayersResponse {
  players: PlayerChoice[];
  current: number;
}

// ── players ────────────────────────────────────────────────────────────────────────────────
export interface PlayerPrefs {
  text_size?: 'normal' | 'large' | 'xlarge';
  high_contrast?: boolean;
  reduce_motion?: boolean;
  sun_mode?: boolean;
  family_mode?: boolean;
  sound?: boolean;
  vibration?: boolean;
}
export interface Me {
  id: number;
  nickname: string;
  age_group: AgeGroup;
  locale: Lang;
  prefs: PlayerPrefs;
  /** 08x-xxx-1234 */
  phone_masked: string;
  gp_balance: number;
  /** false = account from the SMS OTP days: the web asks for a PIN before the next run */
  has_pin: boolean;
}
/** needs cookie bcq_pending (after OTP) */
export interface CreateUserRequest {
  nickname: string;
  age_group: AgeGroup;
  /** required (true) when age_group = under15 */
  guardian_consent: boolean;
  consent: true;
  locale?: Lang;
}
export interface UpdateMeRequest {
  nickname?: string;
  locale?: Lang;
  prefs?: PlayerPrefs;
}

// ── orders / payment ───────────────────────────────────────────────────────────────────────
export type PayMethod = 'promptpay' | 'card' | 'invoice' | 'free';
export type OrderStatus = 'pending' | 'paid' | 'invoiced' | 'failed' | 'refunded' | 'partially_refunded';
export interface InvoiceInfo {
  org: string;
  tax_id: string;
  email: string;
}
export interface CreateOrderRequest {
  kind: OrderKind;
  mode: Mode;
  /** solo = 1 · team 2–6 · school ≥ 10 (settings.group_sizes) */
  seats: number;
  method: PayMethod;
  /** team / school: the name typed on Register */
  group_name?: string;
  /** method = invoice (school only) */
  invoice?: InvoiceInfo;
}
export interface GroupBrief {
  id: number;
  join_code: string;
  name: string;
  expires_at: string;
}
export interface OrderView {
  id: number;
  order_code: string;
  kind: OrderKind;
  mode: Mode;
  seats: number;
  price_each: number;
  amount: number;
  method: PayMethod;
  status: OrderStatus;
  created_at: string;
  paid_at: string | null;
  /** team / school once paid (or invoiced) */
  group: GroupBrief | null;
  /** the buyer's run once paid */
  run_id: number | null;
}
export interface CreateOrderResponse {
  order: OrderView;
  /** text to encode as the PromptPay QR */
  promptpay_qr?: string;
  /** method = promptpay: when the QR stops being valid = created_at + settings.payment.promptpay_qr_minutes (the
   *  expire job then fails the order; the page shows PayFailed) */
  promptpay_expires_at?: string;
  /** open this page to pay by card; the gateway returns to /start/pay/success|failed?order=<id> */
  card_redirect_url?: string;
  /** PAYMENT_PROVIDER=mock: no money moves; the Payment page shows "จำลอง: จ่ายสำเร็จ / ไม่สำเร็จ" buttons that
   *  POST /payments/mock/checkout/:order_code {result} (JSON) */
  mock_payment?: boolean;
}

// ── groups ─────────────────────────────────────────────────────────────────────────────────
/** GET /groups/by-code/:code, or 404 GROUP_CODE_INVALID (details.reason: not_found | expired | full) */
export interface GroupByCode {
  id: number;
  kind: 'team' | 'school';
  name: string;
  mode: Mode;
  seats: number;
  seats_used: number;
  host_nickname: string;
  expires_at: string;
}
export interface JoinGroupRequest {
  code: string;
}
export interface JoinGroupResponse {
  group_id: number;
  run_id: number;
}
export interface GroupMemberView {
  user_id: number;
  nickname: string;
  is_host: boolean;
  plays: boolean;
  stations_done: number;
  run_score: number;
}
export interface GroupView {
  id: number;
  kind: 'team' | 'school';
  name: string;
  mode: Mode;
  join_code: string;
  seats: number;
  seats_used: number;
  expires_at: string;
  /** average run score of members who play (04 §6) */
  average: number;
  members: GroupMemberView[];
  /** the signed-in player is the host */
  is_host: boolean;
}

// ── runs ───────────────────────────────────────────────────────────────────────────────────
export type RunStatus = 'active' | 'completed' | 'expired' | 'refunded';
export interface RunView {
  id: number;
  mode: Mode;
  status: RunStatus;
  play_date: string;
  valid_until: string;
  run_score: number;
  group_id: number | null;
  stations_done: number;
  stations_total: number;
  /** phase 2: progress of every station in this run (GET /me/run/current) */
  stations?: RunStationProgress[];
}
export interface CurrentRunResponse {
  run: RunView | null;
  gp_balance: number;
}

/** Error codes the onboarding pages translate (error.code). */
export type OnboardingErrorCode =
  | 'VALIDATION'
  | 'RATE_LIMITED'
  | 'OTP_INVALID'
  | 'OTP_EXPIRED'
  | 'OTP_TOO_MANY_ATTEMPTS'
  | 'PHONE_INVALID'
  | 'PHONE_PLAYER_LIMIT'
  | 'NO_PENDING'
  | 'NO_SESSION'
  | 'NICKNAME_NOT_ALLOWED'
  | 'GUARDIAN_CONSENT_REQUIRED'
  | 'SEATS_OUT_OF_RANGE'
  | 'METHOD_NOT_ALLOWED'
  | 'PARK_CLOSED'
  | 'RUN_ALREADY_ACTIVE'
  | 'ORDER_NOT_FOUND'
  | 'GROUP_CODE_INVALID'
  | 'GROUP_FULL'
  | 'GROUP_OTHER_TODAY'
  | 'GROUP_NOT_FOUND';
