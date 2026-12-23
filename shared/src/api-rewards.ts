// REST contract, phase 5a: GP history, rewards & discount redemption (player) and the shop app.
// docs/07-api.md (player: /me/gp-ledger, /rewards, /shops, /redemptions; shop: /api/shop/*), 03 §7, 04 §5 §8, 08.
import type { GpRate, I18nText } from './types';
import type { TreeBlock } from './rules/trees';

// ── player: GP history ────────────────────────────────────────────────────────────────────

export type LedgerReasonCode =
  | 'checkin'
  | 'play'
  | 'explore'
  | 'quiz'
  | 'scan'
  | 'complete_bonus'
  | 'set_bonus'
  | 'perfect_bonus'
  | 'duel'
  | 'redeem'
  | 'refund_redeem'
  | 'staff_adjust'
  | 'expire'
  | 'review';

export interface LedgerItem {
  id: number;
  /** + earned, − spent */
  delta: number;
  reason: LedgerReasonCode;
  /** what caused it (ref_type/ref_id in gp_ledger), null when none */
  ref: { type: string; id: number | null } | null;
  /**
   * Extra words for the row label, when known: station number for checkin/play, shop name for redeem,
   * reward name for an item redemption, staff note for staff_adjust, plant name (request language, else Thai)
   * for an explorer play (explore) and a plant-sign scan (scan).
   */
  detail: { station?: number; shop?: I18nText; reward?: I18nText; note?: string; plant?: string } | null;
  /** ISO UTC */
  created_at: string;
  /** balance right after this row (running sum, oldest → newest) */
  balance_after: number;
}

/** GET /me/gp-ledger?cursor=&limit=&filter=all|in|out — newest first, cursor paging. */
export interface LedgerPage {
  items: LedgerItem[];
  /** pass back as ?cursor= for the next (older) page; null = no more */
  next_cursor: string | null;
  gp_balance: number;
  /** GP held by issued, unexpired redemption QRs (not deducted yet) */
  reserved: number;
  /** GP usable until the end of the current season (04 §5): ISO UTC season end, null when no season */
  expires_at: string | null;
}

// ── player: rewards & shops ─────────────────────────────────────────────────────────────

export interface RewardItemView {
  id: number;
  name: I18nText;
  cost_gp: number;
  /** null = unlimited */
  stock: number | null;
  /** false when out of stock or the player cannot afford it with the available GP */
  available: boolean;
  /** rewards are not bound to a shop in the schema: always null for now */
  shop: { id: number; name: I18nText } | null;
  /** uploaded picture (URL under UPLOAD_PUBLIC_URL) set in the back office; null = draw the icon */
  image: string | null;
  /** icon of the tile chosen in the back office; null/absent = pick it from the name */
  kind?: RewardKind | null;
  owned: boolean;
}

export interface OwnedWallpaper {
  id: number;
  reward_id: number;
  name: I18nText;
  image: string | null;
  redeemed_at: string;
}

/** Icon families of reward tiles (rewards.kind). */
export const REWARD_KINDS = ['wallpaper', 'drink', 'discount', 'seeds', 'card', 'gift', 'tree'] as const;
export type RewardKind = (typeof REWARD_KINDS)[number];

export interface RedeemRules {
  min_gp: number;
  step_gp: number;
  /** discount may be at most this % of the bill (checked by the shop) */
  max_percent_of_bill: number;
  /** QR life in minutes */
  token_minutes: number;
}

/** A redemption the player made (Rewards history / ShopList "recent"). */
export interface RedemptionHistoryItem {
  token: string;
  short_code: string;
  kind: 'discount' | 'item';
  status: RedemptionStatusCode;
  gp: number;
  baht: number | null;
  reward: { id: number; name: I18nText } | null;
  shop: { id: number; name: I18nText } | null;
  created_at: string;
  redeemed_at: string | null;
}

/** GET /rewards */
export interface RewardsResponse {
  gp_balance: number;
  /** GP held by issued, unexpired QRs */
  reserved: number;
  /** gp_balance − reserved */
  available: number;
  /** baht value of `available` (rounded down, 04 §8) */
  available_baht: number;
  /** 100 GP = 2 ฿ → {gp:100, baht:2} */
  rate: GpRate;
  rules: RedeemRules;
  /** GP choices for the discount picker (min … max in steps), [] when below the minimum */
  options: number[];
  discount_on: boolean;
  items: RewardItemView[];
  /** issued, unexpired QRs (resume RedeemQR) */
  pending: RedemptionHistoryItem[];
  /** latest finished redemptions (redeemed), newest first, at most 10 */
  recent: RedemptionHistoryItem[];
  wallpapers: OwnedWallpaper[];
  tree: TreeView | null;
}

export interface TreeView {
  reward_id: number;
  name: I18nText;
  price_gp: number;
  left_today: number;
  total: number;
  given_total: number;
  pickup: I18nText;
  block: TreeBlock | null;
  missing_gp: number;
  qr_minutes: number;
}

export interface AdminTreeView {
  enabled: boolean;
  open_claim: boolean;
  start_date: string | null;
  today: { quota: number; given: number; live: number; left: number; price_gp: number } | null;
  given_total: number;
  total: number;
  pickup: I18nText;
}

export interface TreeClaimView {
  status: RedemptionStatusCode;
  reward_name: string;
  nickname: string;
  phone_last4: string;
  created_at: string;
  expires_at: string;
  redeemed_at: string | null;
  seconds_left: number;
}

/** GET /shops (public) */
export interface ShopView {
  id: number;
  name: I18nText;
  kind: ShopKind;
  /** where the shop is ("หน้าโรงเรือน 7"), set in the back office; null/absent = not given */
  location?: I18nText | null;
}

export const SHOP_KINDS = ['drink', 'food', 'souvenir', 'plants', 'other'] as const;
export type ShopKind = (typeof SHOP_KINDS)[number];

// ── player: redemption QR ──────────────────────────────────────────────────────────────

/** POST /redemptions (5/min/user) */
export type CreateRedemptionRequest = { kind: 'discount'; gp: number } | { kind: 'item'; reward_id: number };

export interface CreateRedemptionResponse {
  /** single use; put it in the QR as-is */
  token: string;
  /** first 8 characters of the token (Crockford base32, upper case) for the shop to type when the camera fails; show as XXXX-XXXX */
  short_code: string;
  expires_at: string;
  kind: 'discount' | 'item';
  /** GP reserved now (deducted only when the shop confirms) */
  gp: number;
  /** discount: baht this QR is worth at most (rounded down); item: null */
  baht: number | null;
  reward: { id: number; name: I18nText; kind: RewardKind | null } | null;
}
/**
 * Errors: REDEEM_MIN · REDEEM_STEP · GP_NOT_ENOUGH (balance − reserved too low) · REWARD_NOT_FOUND ·
 * REWARD_OUT_OF_STOCK · RATE_LIMITED · VALIDATION
 */

export interface WallpaperRedemptionRequest {
  reward_id: number;
  cost_gp?: number;
}

export interface WallpaperRedemptionResponse extends OwnedWallpaper {
  gp: number;
  gp_balance: number;
}

export type RedemptionStatusCode = 'issued' | 'redeemed' | 'expired' | 'cancelled';

/** GET /redemptions/:token (owner only; 404 REDEEM_NOT_FOUND otherwise). Also pushed by Socket.IO. */
export interface RedemptionStatus {
  token: string;
  short_code: string;
  /** an issued QR past expires_at is reported as expired */
  status: RedemptionStatusCode;
  kind: 'discount' | 'item';
  /** issued: GP reserved · redeemed: GP actually deducted */
  gp: number;
  /** issued: baht the QR is worth at most · redeemed: discount given */
  baht: number | null;
  reward: { id: number; name: I18nText; kind: RewardKind | null } | null;
  expires_at: string;
  redeemed_at: string | null;
  shop: { id: number; name: I18nText } | null;
  /** redeemed discount: the bill the shop typed */
  bill_amount: number | null;
  /** redeemed: player's balance after the deduction */
  gp_balance?: number;
}

/** POST /redemptions/:token/cancel (owner; issued only) → RedemptionStatus with status 'cancelled'. 409 REDEEM_USED / REDEEM_EXPIRED. */

/**
 * Realtime (Socket.IO, path /socket.io, namespace `/redemptions`): the handshake must carry the bcq_player
 * cookie (same-origin web app does this by itself). The socket joins the player's own room on connect.
 * Server → client event `redemption:update` with a RedemptionStatus whenever a QR of this player is
 * redeemed, cancelled or expired. Client → server `redemption:watch` {token} (ack → RedemptionStatus | {error})
 * returns the current status at once (use after a reconnect). Polling GET /redemptions/:token stays valid.
 */
export const REDEMPTION_NAMESPACE = '/redemptions';
export const REDEMPTION_EVENT = 'redemption:update';
export const REDEMPTION_WATCH = 'redemption:watch';

// ── shop app (/api/shop/*, cookie bcq_shop 12 h, Thai only) ──────────────────────────────

export interface ShopLoginRequest {
  username: string;
  password: string;
  /**
   * the shop code typed on ShopLogin (รหัสร้าน, any case, spaces/dashes and leading zeros of the number ignored:
   * "shop 3" = "SHOP-03"). When sent it must be the code of the account's shop, else 401 SHOP_CODE_MISMATCH
   * (checked only after the password is right).
   */
  shop_code?: string;
}

/** Shop code compared loosely: upper case, no spaces/dashes, no leading zeros in the number ("shop 3" = "SHOP-03"). */
export function shopCodeKey(code: string): string {
  return code
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '')
    .replace(/(^|\D)0+(?=\d)/g, '$1');
}

/** Default code of a shop that has none: SHOP- + 2-digit id. */
export const defaultShopCode = (id: number) => `SHOP-${String(id).padStart(2, '0')}`;

/**
 * POST /shop/auth/login → ShopMe · GET /shop/me · POST /shop/auth/logout → {ok:true}.
 * 401 LOGIN_FAILED / NO_SESSION / SHOP_CODE_MISMATCH
 */
export interface ShopMe {
  id: number;
  username: string;
  display_name: string;
  shop: ShopView;
  /** the shop's code (shops.code; 'SHOP-' + 2-digit id when none was set) */
  code: string;
}

/**
 * GET /shop/redemptions/:token — what ShopScan → ShopConfirm shows. `:token` may be the full token (QR) or the
 * 8-character short code typed by hand (dashes/spaces ignored, any case); the same applies to /confirm.
 * Errors (→ ShopError): 404 REDEEM_NOT_FOUND · 410 REDEEM_EXPIRED · 409 REDEEM_USED · 409 REDEEM_CANCELLED
 */
export interface ShopRedemptionView {
  /** the full token: use it for /confirm */
  token: string;
  short_code: string;
  kind: 'discount' | 'item';
  status: 'issued';
  nickname: string;
  /** GP on the QR (discount: the most that can be used; item: the price) */
  gp: number;
  /** discount: the most baht the QR is worth (rounded down); item: null */
  max_baht: number | null;
  /** discount: smallest bill that allows the full max_baht (max_baht × 100 / max_percent_of_bill) */
  min_bill_for_full: number | null;
  max_percent_of_bill: number;
  /** discount: the smallest GP a (partly used) discount may use, from the QR's snapshot; item: null */
  min_gp: number | null;
  /** the rate on the QR (fixed when the player made it) */
  rate: GpRate;
  reward: { id: number; name: I18nText; stock: number | null; kind: RewardKind | null } | null;
  expires_at: string;
  /** seconds left (server clock), for the "ใช้ได้อีก m:ss" label */
  seconds_left: number;
}

/**
 * POST /shop/redemptions/:token/confirm
 * discount: bill_amount required. discount_baht optional (whole baht, ≤ max_baht); omitted = max_baht.
 * The discount must be ≤ max_percent_of_bill % of the bill, else 400 REDEEM_OVER_BILL {details:{max_baht}}.
 * Only the GP for the baht given is deducted (bahtToGp); the rest stays with the player.
 * item: body may be empty.
 * Errors: REDEEM_NOT_FOUND · REDEEM_EXPIRED · REDEEM_USED · REDEEM_CANCELLED · REDEEM_OVER_BILL · REDEEM_BAHT_TOO_HIGH ·
 * GP_NOT_ENOUGH · REWARD_OUT_OF_STOCK · VALIDATION
 */
export interface ShopConfirmRequest {
  bill_amount?: number;
  discount_baht?: number;
}

export interface ShopConfirmResponse {
  token: string;
  status: 'redeemed';
  kind: 'discount' | 'item';
  nickname: string;
  /** GP actually deducted */
  gp_used: number;
  /** GP on the QR that was not needed (stays with the player) */
  gp_returned: number;
  discount_baht: number | null;
  bill_amount: number | null;
  /** bill − discount */
  pay_amount: number | null;
  reward: { id: number; name: I18nText } | null;
  redeemed_at: string;
}

/** GET /shop/history?date=YYYY-MM-DD (Bangkok day, default today) · GET /shop/history.csv?date= (UTF-8 BOM, Thai headers) */
export interface ShopHistoryRow {
  /** short code of the QR */
  code: string;
  redeemed_at: string;
  nickname: string;
  kind: 'discount' | 'item';
  bill_amount: number | null;
  gp_used: number;
  discount_baht: number | null;
  reward_name: string | null;
  staff_name: string;
}

export interface ShopHistoryResponse {
  date: string;
  shop: ShopView;
  rows: ShopHistoryRow[];
  totals: { count: number; gp_used: number; discount_baht: number; bill_amount: number; items: number };
}

// ── back office: shops, shop staff accounts, rewards (/api/admin/*, AdminShops, docs/08) ──────────────

/**
 * Roles: admin and staff both manage shops and shop staff accounts (staff only lose finance + settings, 08).
 * Every change is written to audit_log (passwords never). Errors: VALIDATION · SHOP_NOT_FOUND · SHOP_CODE_TAKEN ·
 * SHOP_STAFF_NOT_FOUND · LOGIN_TAKEN · REWARD_NOT_FOUND · IMAGE_INVALID · TOO_LARGE
 */
export type ShopStaffRole = 'lead' | 'staff';

export interface AdminShopStaff {
  id: number;
  shop_id: number;
  display_name: string;
  /** login name typed on ShopLogin (ชื่อผู้ใช้) */
  username: string;
  /** label only: lead = หัวหน้าร้าน, staff = พนักงาน */
  role: ShopStaffRole;
  active: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface AdminShopRow {
  id: number;
  /** shop code for ShopLogin (upper case) */
  code: string;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  kind: ShopKind;
  location_th: string | null;
  location_en: string | null;
  location_zh: string | null;
  /** false = พักรายการ (hidden from players, its accounts cannot sign in) */
  active: boolean;
  /** every account of the shop, active first */
  staff: AdminShopStaff[];
  created_at: string;
}

export interface AdminShopsResponse {
  shops: AdminShopRow[];
}

export interface AdminShopsStats {
  from: string;
  to: string;
  season_start: string | null;
  discount: { total_baht: number; count: number; days: { date: string; baht: number; count: number }[] };
  shops: { id: number; count: number; discount_baht: number }[];
  rewards: { total: number; items: { id: number; name_th: string; count: number }[] };
}

/** POST /admin/shops → 201 AdminShopRow. code omitted = 'SHOP-' + 2-digit id. */
export interface AdminShopCreate {
  name_th: string;
  name_en?: string | null;
  name_zh?: string | null;
  kind: ShopKind;
  /** 2–20 of A–Z 0–9 and "-", stored upper case; unique (also ignoring dashes and leading zeros) */
  code?: string;
  location_th?: string | null;
  location_en?: string | null;
  location_zh?: string | null;
  active?: boolean;
}

/** PATCH /admin/shops/:id → AdminShopRow (at least one field) */
export type AdminShopPatch = Partial<AdminShopCreate>;

/**
 * GET /admin/shops/report.csv?from=&to= — one row per shop (UTF-8 BOM, Thai headers):
 * code, name, kind, active, accounts, redemptions, discount baht, GP used, items.
 */

/** POST /admin/shops/:id/staff → 201 AdminShopStaffCreated. password omitted = a generated one (returned once). */
export interface AdminShopStaffCreate {
  display_name: string;
  /** 3–60 of a–z 0–9 . _ - (unique over every shop) */
  username: string;
  role?: ShopStaffRole;
  /** 8–200 characters */
  password?: string;
}

export interface AdminShopStaffCreated {
  staff: AdminShopStaff;
  /** the password to hand to the shop: shown once, never stored in clear */
  password: string;
}

/** PATCH /admin/shop-staff/:id → AdminShopStaff. active:false = the account is signed out at once. */
export interface AdminShopStaffPatch {
  display_name?: string;
  role?: ShopStaffRole;
  active?: boolean;
}

/** POST /admin/shop-staff/:id/password {password?} → {password} (generated when omitted; shown once). */
export interface AdminShopStaffPasswordReset {
  password?: string;
}

export interface AdminBillDiscount {
  enabled: boolean;
}

export interface AdminRewardRow {
  id: number;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  cost_gp: number;
  /** null = unlimited */
  stock: number | null;
  kind: RewardKind | null;
  image: string | null;
  has_file: boolean;
  active: boolean;
  sort_order: number;
  /** confirmed redemptions of this item, all time */
  redeemed: number;
}

/** GET /admin/rewards → AdminRewardRow[] (inactive too) · POST /admin/rewards → 201 AdminRewardRow */
export interface AdminRewardCreate {
  name_th: string;
  name_en?: string | null;
  name_zh?: string | null;
  cost_gp: number;
  /** null/omitted = unlimited */
  stock?: number | null;
  kind?: RewardKind | null;
  active?: boolean;
  sort_order?: number;
}

/** PATCH /admin/rewards/:id → AdminRewardRow */
export type AdminRewardPatch = Partial<AdminRewardCreate>;

/**
 * POST /admin/rewards/:id/image (multipart/form-data, field "image": JPEG/PNG/WebP ≤ 5 MB) → AdminRewardRow
 * (stored as a 512 px WebP when the server has sharp). DELETE /admin/rewards/:id/image → AdminRewardRow.
 */
