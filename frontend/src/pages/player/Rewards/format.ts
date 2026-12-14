// Display helpers shared by Rewards, ShopList, RedeemQR and GPHistory (pure: unit-tested in format.test.ts).
// Only display maths here: what the server returns is the truth (GP → baht comes from the response / shared rules).
import type { I18nText, Lang, RedeemRules, RewardsResponse } from '@bcq/shared';

const TZ = 'Asia/Bangkok';
const LOCALE: Record<Lang, string> = { th: 'th-TH', en: 'en-GB', zh: 'zh-Hans' };

/** Text of the current language, Thai when missing. */
export const loc = (x: I18nText | null | undefined, lang: Lang): string => (x ? (x[lang] ?? x.th ?? x.en ?? '') : '');

/** YYYY-MM-DD of an instant in Bangkok. */
export function bkkDay(d: Date | string | number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));
}

/** "14:32" in Bangkok. */
export function bkkTime(d: Date | string | number): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(d));
}

/** "12 พ.ย." / "12 Nov" / "11月12日" (+ year when not this Bangkok year). */
export function bkkShortDate(d: Date | string | number, lang: Lang, now: Date | number = Date.now()): string {
  const sameYear = bkkDay(d).slice(0, 4) === bkkDay(now).slice(0, 4);
  return new Intl.DateTimeFormat(LOCALE[lang], { timeZone: TZ, day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }).format(new Date(d));
}

/** "31 มี.ค. 2570" / "31 Mar 2027" / "2027年3月31日" */
export function bkkLongDate(d: Date | string | number, lang: Lang): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(d));
}

/** Parts for the "today 14:32" / "12 Nov 15:10" labels: `today` decides which i18n key to use. */
export function whenParts(d: Date | string | number, lang: Lang, now: Date | number = Date.now()) {
  return { today: bkkDay(d) === bkkDay(now), date: bkkShortDate(d, lang, now), time: bkkTime(d) };
}

/** Bounds of the discount stepper: min/step from the rules, max = the largest choice the server offers. */
export function discountBounds(r: Pick<RewardsResponse, 'options'> & { rules: Pick<RedeemRules, 'min_gp' | 'step_gp'> }) {
  const max = r.options.length ? Math.max(...r.options) : 0;
  return { min: r.rules.min_gp, step: Math.max(1, r.rules.step_gp), max };
}

/** Clamp a GP amount into [min, max] on the step grid (min + k·step). 0 when nothing can be redeemed. */
export function snapGp(gp: number, b: { min: number; step: number; max: number }): number {
  if (b.max < b.min || b.max <= 0) return 0;
  const v = Math.min(b.max, Math.max(b.min, gp));
  return b.min + Math.floor((v - b.min) / b.step) * b.step;
}

/** First amount on the stepper: the last discount the player used (if it still fits), else the largest. */
export function defaultGp(r: Pick<RewardsResponse, 'options' | 'recent'> & { rules: Pick<RedeemRules, 'min_gp' | 'step_gp'> }): number {
  const b = discountBounds(r);
  const last = r.recent.find((x) => x.kind === 'discount')?.gp;
  return snapGp(last ?? b.max, b);
}

/** Countdown to `expiresAt`: whole seconds left (rounded up), "m:ss" and the part of the ring still left (1 → 0). */
export function countdown(expiresAt: string | number | Date, now: number, totalSec: number) {
  const ms = new Date(expiresAt).getTime() - now;
  const secs = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return {
    secs,
    m,
    s,
    label: `${m}:${String(s).padStart(2, '0')}`,
    left: totalSec > 0 ? Math.min(1, Math.max(0, ms / (totalSec * 1000))) : 0,
    over: ms <= 0,
  };
}

/** XXXX-XXXX for the 8-character short code the shop can type. */
export const shortCodeLabel = (code: string) => (code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code);
