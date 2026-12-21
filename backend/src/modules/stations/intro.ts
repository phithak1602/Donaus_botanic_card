import type { I18nText, StationIntro } from '@bcq/shared';
import { LANGS, STATION_RULES } from '@bcq/shared';
import { json, one, type Db } from '../../db';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function textsOf(v: unknown): I18nText | null {
  if (!isObject(v)) return null;
  const out: I18nText = {};
  for (const l of LANGS) {
    const t = v[l];
    if (typeof t === 'string' && t) out[l] = t;
  }
  return out;
}

export function introOf(value: unknown): StationIntro | null {
  const raw = json<unknown>(value, null);
  if (!isObject(raw) || !Array.isArray(raw.rules) || raw.rules.length !== STATION_RULES) return null;
  const title = textsOf(raw.title);
  const tip = textsOf(raw.tip);
  if (!title || !tip) return null;
  const rules: StationIntro['rules'] = [];
  for (const r of raw.rules as unknown[]) {
    const text = isObject(r) ? textsOf(r.text) : null;
    if (!isObject(r) || typeof r.img !== 'string' || !text) return null;
    rules.push({ img: r.img, no: r.no === true, text });
  }
  return { title, tip, rules };
}

export async function stationIntro(db: Db, stationId: number): Promise<StationIntro | null> {
  const row = await one<{ content: unknown }>(db, 'SELECT content FROM station_intro WHERE station_id = ?', [
    stationId,
  ]);
  return row ? introOf(row.content) : null;
}
