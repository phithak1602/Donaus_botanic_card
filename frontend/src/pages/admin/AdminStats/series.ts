import type { AdminStats } from '@bcq/shared';
import { dayCount } from '../_shared/kit';
import type { ColumnItem } from '../_shared/kit';
import { thaiDate } from '../_shared/ui';

const OPENS = 8;
const LAST = 16;
const DAYS_IN_YEAR = 365;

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
