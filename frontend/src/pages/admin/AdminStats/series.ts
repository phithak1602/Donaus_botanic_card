import type { AdminStats } from '@bcq/shared';
import { dayCount } from '../_shared/kit';
import type { ColumnItem, DateRange } from '../_shared/kit';
import { addDays, thaiDate } from '../_shared/ui';

const OPENS = 8;
const LAST = 16;
const DAYS_IN_YEAR = 365;

export function daysOf(range: DateRange): string[] {
  return Array.from({ length: dayCount(range) }, (_, i) => addDays(range.from, i));
}

export interface Scope {
  days: string;
  hour: string;
  sentence: string;
}

export function scopeOf(range: DateRange): Scope {
  const { from, to } = range;
  if (from === to) {
    const day = thaiDate(to, false);
    return { days: day, hour: day, sentence: `เฉพาะวันที่ ${thaiDate(to)}` };
  }
  const n = dayCount(range).toLocaleString('en-US');
  const start = thaiDate(from, from.slice(0, 4) !== to.slice(0, 4));
  return { days: `รวม ${n} วัน`, hour: 'ทุกวัน', sentence: `รวม ${n} วัน ตั้งแต่ ${start} ถึง ${thaiDate(to)}` };
}

export function dayColumns({ from, to, days }: Pick<AdminStats, 'from' | 'to' | 'days'>): ColumnItem[] {
  const withYear = dayCount({ from, to }) > DAYS_IN_YEAR;
  return days.map((d) => ({ key: d.date, label: thaiDate(d.date, withYear), value: d.players }));
}

export function hourColumns(hours: AdminStats['hours']): ColumnItem[] {
  const runs = new Map(hours.map((h) => [h.hour, h.runs]));
  const first = Math.min(OPENS, ...runs.keys());
  const last = Math.max(LAST, ...runs.keys());
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const hour = String(first + i).padStart(2, '0');
    return { key: hour, label: hour, value: runs.get(first + i) ?? 0 };
  });
}
