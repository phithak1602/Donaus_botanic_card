const SHOWN = 100;
const LEAD = 20;

type Fields = Record<string, unknown>;

const isFields = (v: unknown): v is Fields => v !== null && typeof v === 'object' && !Array.isArray(v);

function firstDifference(a: string, b: string): number {
  const end = Math.min(a.length, b.length);
  let i = 0;
  while (i < end && a[i] === b[i]) i += 1;
  return a === b ? 0 : i;
}

function piece(text: string, from: number): string {
  const start = Math.max(0, from - LEAD);
  const end = start + SHOWN;
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

function cut(a: unknown, b: unknown): unknown {
  if (typeof a === 'string') return a.length > SHOWN ? piece(a, typeof b === 'string' ? firstDifference(a, b) : 0) : a;
  if (Array.isArray(a)) return a.map((x, i) => cut(x, Array.isArray(b) ? b[i] : undefined));
  if (isFields(a))
    return Object.fromEntries(Object.entries(a).map(([k, x]) => [k, cut(x, isFields(b) ? b[k] : undefined)]));
  return a;
}

export function excerpts(before: unknown, after: unknown): [unknown, unknown] {
  return [cut(before, after), cut(after, before)];
}

export function onlyFields(value: unknown, fields: readonly string[]): unknown {
  return isFields(value) ? Object.fromEntries(fields.filter((k) => k in value).map((k) => [k, value[k]])) : value;
}
