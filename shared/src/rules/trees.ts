import { DEFAULT_SETTINGS } from '../defaults';
import type { Settings, TreeExchangeSetting } from '../types';

export type TreeConfig = Required<TreeExchangeSetting>;

export type TreeBlock =
  'TREE_ALL_GIVEN' | 'TREE_SOLD_OUT_TODAY' | 'TREE_PHONE_LIMIT' | 'TREE_REVIEW_PENDING' | 'GP_NOT_ENOUGH';

export interface TreeDayRow {
  quota: number;
  given: number;
  price_gp: number;
}

export interface TreeBlockInput {
  left: number;
  allGiven: boolean;
  phoneUsedToday: number;
  perPhone: number;
  reviewPending: boolean;
  available: number;
  price: number;
}

const FALLBACK = DEFAULT_SETTINGS.tree_exchange as TreeConfig;

function count(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 ? raw : fallback;
}

function text(raw: unknown, fallback: string): string {
  return typeof raw === 'string' ? raw : fallback;
}

export function treeConfigOf(s: Partial<Pick<Settings, 'tree_exchange'>>): TreeConfig {
  const raw: Partial<Record<keyof TreeConfig, unknown>> = s.tree_exchange ?? {};
  const pickup: Partial<Record<'th' | 'en' | 'zh', unknown>> =
    raw.pickup && typeof raw.pickup === 'object' ? raw.pickup : {};
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : FALLBACK.enabled,
    start_date: typeof raw.start_date === 'string' ? raw.start_date : FALLBACK.start_date,
    total: count(raw.total, FALLBACK.total),
    first_day: count(raw.first_day, FALLBACK.first_day),
    per_day: count(raw.per_day, FALLBACK.per_day),
    start_price: count(raw.start_price, FALLBACK.start_price),
    min_price: count(raw.min_price, FALLBACK.min_price),
    max_price: count(raw.max_price, FALLBACK.max_price),
    step_percent: count(raw.step_percent, FALLBACK.step_percent),
    per_phone_per_day: count(raw.per_phone_per_day, FALLBACK.per_phone_per_day),
    pickup: {
      th: text(pickup.th, FALLBACK.pickup.th),
      en: text(pickup.en, FALLBACK.pickup.en),
      zh: text(pickup.zh, FALLBACK.pickup.zh),
    },
    qr_minutes: count(raw.qr_minutes, FALLBACK.qr_minutes),
    open_claim: typeof raw.open_claim === 'boolean' ? raw.open_claim : FALLBACK.open_claim,
  };
}

export function roundHundreds(n: number): number {
  return Math.round(n / 100) * 100;
}

export function nextTreeDay(
  prev: TreeDayRow | null,
  givenSoFar: number,
  cfg: TreeConfig,
): { quota: number; price_gp: number } {
  const remaining = cfg.total - givenSoFar;
  if (!prev) return { quota: Math.max(0, Math.min(cfg.first_day, remaining)), price_gp: cfg.start_price };
  const left = prev.quota - prev.given;
  const quota = Math.max(0, Math.min(cfg.per_day + left, remaining));
  const price =
    prev.given >= prev.quota
      ? Math.min(cfg.max_price, roundHundreds((prev.price_gp * (100 + cfg.step_percent)) / 100))
      : Math.max(cfg.min_price, roundHundreds((prev.price_gp * (100 - cfg.step_percent)) / 100));
  return { quota, price_gp: price };
}

export function treeLeft(day: { quota: number; given: number }, live: number): number {
  return Math.max(0, day.quota - day.given - live);
}

export function treeBlock(i: TreeBlockInput): TreeBlock | null {
  if (i.allGiven) return 'TREE_ALL_GIVEN';
  if (i.left <= 0) return 'TREE_SOLD_OUT_TODAY';
  if (i.phoneUsedToday >= i.perPhone) return 'TREE_PHONE_LIMIT';
  if (i.reviewPending) return 'TREE_REVIEW_PENDING';
  if (i.available < i.price) return 'GP_NOT_ENOUGH';
  return null;
}
