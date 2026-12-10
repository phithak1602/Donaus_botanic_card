// "Today" rules use Bangkok time; the database stores UTC (docs/06).

function parts(d: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(d)) o[p.type] = p.value;
  return o;
}

/** Calendar date (YYYY-MM-DD) in the given zone. */
export function zonedDate(d: Date, timeZone = 'Asia/Bangkok'): string {
  const p = parts(d, timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Offset of the zone from UTC in minutes at instant d. */
export function zoneOffsetMinutes(d: Date, timeZone = 'Asia/Bangkok'): number {
  const p = parts(d, timeZone);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
}

/** UTC instant of a local wall-clock time (date YYYY-MM-DD, time HH:MM) in the zone. */
export function zonedTimeToUtc(date: string, time: string, timeZone = 'Asia/Bangkok'): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d, hh, mm, 0, 0));
  const off = zoneOffsetMinutes(guess, timeZone);
  return new Date(guess.getTime() - off * 60000);
}

/** Park closing instant of the day `now` falls on (runs and group codes expire then). */
export function parkCloseUtc(now: Date, close: string, timeZone = 'Asia/Bangkok'): Date {
  return zonedTimeToUtc(zonedDate(now, timeZone), close, timeZone);
}

/** Start (00:00) of the zone's day containing `now`, as a UTC instant. */
export function zonedDayStartUtc(now: Date, timeZone = 'Asia/Bangkok'): Date {
  return zonedTimeToUtc(zonedDate(now, timeZone), '00:00', timeZone);
}
