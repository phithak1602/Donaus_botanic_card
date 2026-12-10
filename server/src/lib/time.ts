import { zonedDate, parkCloseUtc, zonedDayStartUtc } from '@bcq/shared';
import type { Settings } from '@bcq/shared';
import { tz } from '../settings';

/** Clock that tests can move. */
let offsetMs = 0;
export const now = () => new Date(Date.now() + offsetMs);
export function setClockOffsetForTests(ms: number) {
  offsetMs = ms;
}

export const today = (s: Settings, d = now()) => zonedDate(d, tz(s));
/** When today's runs and group codes end: park close, or midnight (Asia/Bangkok) when the park is open 24 hours. */
export const closeOfToday = (s: Settings, d = now()) =>
  s.park_hours.always_open ? endOfToday(s, d) : parkCloseUtc(d, s.park_hours.close, tz(s));
/** Midnight at the end of today in the park's time zone (start of tomorrow). */
export const endOfToday = (s: Settings, d = now()) =>
  zonedDayStartUtc(new Date(zonedDayStartUtc(d, tz(s)).getTime() + 36 * 3600_000), tz(s));
export const startOfToday = (s: Settings, d = now()) => zonedDayStartUtc(d, tz(s));
export const addMinutes = (d: Date, m: number) => new Date(d.getTime() + m * 60000);
