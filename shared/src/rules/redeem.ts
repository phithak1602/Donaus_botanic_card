import type { GpRate, RedeemSettings, Settings } from '../types';

/** GP → whole baht, rounded down (1,939 GP = 38 ฿ at 100 GP = 2 ฿). */
export function gpToBaht(gp: number, rate: GpRate): number {
  if (gp <= 0) return 0;
  return Math.floor((gp * rate.baht) / rate.gp);
}

/** GP actually used for a whole number of baht (38 ฿ = 1,900 GP). */
export function bahtToGp(baht: number, rate: GpRate): number {
  return Math.ceil((baht * rate.gp) / rate.baht);
}

/** What a discount request of `gp` really costs and gives. */
export function discountFor(gp: number, rate: GpRate) {
  const baht = gpToBaht(gp, rate);
  return { baht, gpUsed: bahtToGp(baht, rate) };
}

export type RedeemCheck = { ok: true } | { ok: false; code: 'REDEEM_MIN' | 'REDEEM_STEP' | 'GP_NOT_ENOUGH' };

/** Validate a discount request: at least min_gp, in steps of step_gp, within the balance. */
export function checkDiscountRequest(gp: number, balance: number, r: RedeemSettings): RedeemCheck {
  if (!Number.isInteger(gp) || gp < r.min_gp) return { ok: false, code: 'REDEEM_MIN' };
  if (gp % r.step_gp !== 0) return { ok: false, code: 'REDEEM_STEP' };
  if (gp > balance) return { ok: false, code: 'GP_NOT_ENOUGH' };
  return { ok: true };
}

/** The shop checks the bill: a discount may be at most max_bill_pct % of the bill. */
export function discountAllowedForBill(discountBaht: number, billBaht: number, maxBillPct: number): boolean {
  if (!(billBaht > 0)) return false;
  return discountBaht * 100 <= billBaht * maxBillPct;
}

/** Largest redeemable GP for a balance (whole steps, at least min). 0 = not enough. */
export function maxRedeemableGp(balance: number, r: RedeemSettings): number {
  const top = Math.floor(balance / r.step_gp) * r.step_gp;
  return top >= r.min_gp ? top : 0;
}

/** Choices shown on the Rewards screen (min … max in steps). */
export function redeemOptions(balance: number, r: RedeemSettings, count = 4): number[] {
  const max = maxRedeemableGp(balance, r);
  if (!max) return [];
  const out = new Set<number>([r.min_gp]);
  const span = max - r.min_gp;
  for (let i = 1; i < count; i++) {
    const v = r.min_gp + Math.round((span * i) / (count - 1) / r.step_gp) * r.step_gp;
    out.add(Math.min(max, v));
  }
  return [...out].sort((a, b) => a - b);
}

export function discountOn(s: Partial<Pick<Settings, 'discount'>>): boolean {
  return s.discount?.enabled !== false;
}
