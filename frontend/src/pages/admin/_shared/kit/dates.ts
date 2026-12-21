import { MONTHS, addDays, thaiDate } from '../ui';

export interface DateRange {
  from: string;
  to: string;
}

export type DatePreset = 'today' | 'yesterday' | 'last7' | 'last30' | 'month' | 'lastMonth' | 'season';

export const MAX_DAYS = 400;

export const MONTHS_LONG = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

const pad = (n: number) => String(n).padStart(2, '0');

function realDay(y: number, m: number, d: number): string | null {
  const t = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function isDay(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return Boolean(m && realDay(Number(m[1]), Number(m[2]), Number(m[3])));
}

export function dayCount({ from, to }: DateRange): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

export function isRange(range: DateRange, today: string): boolean {
  return (
    isDay(range.from) && isDay(range.to) && range.from <= range.to && range.to <= today && dayCount(range) <= MAX_DAYS
  );
}

export function presetRange(preset: DatePreset, today: string, seasonStart?: string | null): DateRange {
  const first = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = addDays(first, -1);
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday':
      return { from: addDays(today, -1), to: addDays(today, -1) };
    case 'last7':
      return { from: addDays(today, -6), to: today };
    case 'last30':
      return { from: addDays(today, -29), to: today };
    case 'month':
      return { from: first, to: today };
    case 'lastMonth':
      return { from: `${lastMonthEnd.slice(0, 7)}-01`, to: lastMonthEnd };
    case 'season': {
      const earliest = addDays(today, 1 - MAX_DAYS);
      const start = seasonStart ?? earliest;
      return { from: start > today ? today : start < earliest ? earliest : start, to: today };
    }
  }
}

export function rangeText({ from, to }: DateRange): string {
  if (from === to) return thaiDate(from);
  return `${thaiDate(from, from.slice(0, 4) !== to.slice(0, 4))} ถึง ${thaiDate(to)}`;
}

export function parseThaiDate(text: string): string | null {
  const s = text.trim();
  if (isDay(s)) return s;
  const slash = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(s);
  if (slash) return realDay(Number(slash[3]) - 543, Number(slash[2]), Number(slash[1]));
  const word = /^(\d{1,2})\s*([^\d\s]+)\s*(\d{4})$/.exec(s);
  if (!word) return null;
  const at = Math.max(MONTHS.indexOf(word[2]), MONTHS_LONG.indexOf(word[2]));
  return at < 0 ? null : realDay(Number(word[3]) - 543, at + 1, Number(word[1]));
}

export function monthTitle(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS_LONG[m - 1]} ${y + 543}`;
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

export function monthGrid(month: string): (string | null)[][] {
  const [y, m] = month.split('-').map(Number);
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_unused, i) => {
      const d = week * 7 + i - lead + 1;
      return d >= 1 && d <= days ? `${month}-${pad(d)}` : null;
    }),
  );
}
