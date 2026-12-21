import { zonedDate, zonedTimeToUtc } from '@bcq/shared';
import { z } from 'zod';
import { bad } from './errors';
import { now } from './time';

const ZONE = 'Asia/Bangkok';
const DAY_MS = 86_400_000;
const DEFAULT_DAYS = 7;

const ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => {
    const at = new Date(`${d}T00:00:00Z`);
    return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(d);
  });
const rangeQuery = z.object({ from: ymd.optional(), to: ymd.optional() });

export interface DayRange {
  from: string;
  to: string;
  start: Date;
  end: Date;
}

export function parseRange(query: unknown, { maxDays }: { maxDays: number }): DayRange {
  const parsed = rangeQuery.safeParse(query);
  if (!parsed.success) throw bad('RANGE_INVALID', 'from and to are dates like 2026-12-21');
  const at = now();
  const from = parsed.data.from ?? zonedDate(new Date(at.getTime() - (DEFAULT_DAYS - 1) * DAY_MS), ZONE);
  const to = parsed.data.to ?? zonedDate(at, ZONE);
  if ((parsed.data.from === undefined) !== (parsed.data.to === undefined))
    throw bad('RANGE_INVALID', 'send both from and to, or neither');
  if (to < from) throw bad('RANGE_INVALID', 'to is before from');
  const start = zonedTimeToUtc(from, '00:00', ZONE);
  const end = new Date(zonedTimeToUtc(to, '00:00', ZONE).getTime() + DAY_MS);
  if (end.getTime() - start.getTime() > maxDays * DAY_MS) throw bad('RANGE_TOO_LONG', `at most ${maxDays} days`);
  return { from, to, start, end };
}
