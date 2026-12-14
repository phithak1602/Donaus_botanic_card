// Content shared by stations, signs and admin: season choice, language fallback, card views built from
// card_templates + plants (+ the player's user_cards row when owned).
import type { CardKind, CardView, Element, GameItem, I18nText, Lang, QuizItem, Settings, Tier } from '@bcq/shared';
import { LANGS } from '@bcq/shared';
import { json, one, type Db } from '../../db';
import { conflict } from '../../lib/errors';
import { seasonFor } from '../runs/service';

/**
 * Season whose content is shown at `at`: as for a sale (live covering now, else draft covering now), else the
 * newest season so the map never goes blank between seasons. 409 NO_SEASON when the table is empty.
 */
export async function contentSeason(db: Db, at: Date): Promise<number> {
  const s = await seasonFor(db, at);
  if (s != null) return s;
  const r = await one<{ id: number }>(db, "SELECT id FROM seasons ORDER BY (status = 'live') DESC, starts_at DESC LIMIT 1");
  if (!r) throw conflict('NO_SEASON', 'No season is open');
  return Number(r.id);
}

/** Only languages that have text (I18nText is partial; the page falls back itself). */
export function i18n(th: string | null | undefined, en: string | null | undefined, zh: string | null | undefined): I18nText {
  const out: I18nText = {};
  if (th) out.th = th;
  if (en) out.en = en;
  if (zh) out.zh = zh;
  return out;
}

/** Fallback order for a language: requested → settings.languages.fallback → th. */
export function langOrder(lang: Lang, s: Pick<Settings, 'languages'>): Lang[] {
  const fb = s.languages?.fallback ?? 'en';
  return [...new Set<Lang>([lang, fb, 'th'])];
}

/** First non-empty value of `get(l)` in the fallback order. */
export function pickLang<T>(order: Lang[], get: (l: Lang) => T | null | undefined, empty: (v: T) => boolean = (v) => v == null || (v as any) === ''): T | null {
  for (const l of order) {
    const v = get(l);
    if (v != null && !empty(v)) return v;
  }
  return null;
}

export interface PlantRow {
  id: number;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  scientific: string;
  family: string | null;
  status_iucn: string | null;
  cites: string | null;
  element: Element | null;
  default_role: CardKind;
  location_th: string | null;
  location_en: string | null;
  location_zh: string | null;
}

export interface TemplateRow {
  id: number;
  season_id: number;
  plant_id: number;
  station_id: number | null;
  kind: CardKind;
  card_no: string;
  art_url: string | null;
  game_assets: unknown;
  content: unknown;
  station_facts: unknown;
  quiz: unknown;
  host_mascot: string | null;
  mascot_lines: unknown;
}

export interface SeasonRow {
  id: number;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
}

export interface UserCardRow {
  id: number;
  best_step: number | null;
  atk: number | null;
  tier: Tier | null;
  serial: string;
  earned_at: Date;
}

export const plantById = (db: Db, id: number) => one<PlantRow>(db, 'SELECT * FROM plants WHERE id = ?', [id]);
export const seasonById = (db: Db, id: number) => one<SeasonRow>(db, 'SELECT id, name_th, name_en, name_zh FROM seasons WHERE id = ?', [id]);
export const templateById = (db: Db, id: number) => one<TemplateRow>(db, 'SELECT * FROM card_templates WHERE id = ?', [id]);

/** Template of a plant in a season (one per kind; signs prefer the collectible kinds). */
export const templateForPlant = (db: Db, seasonId: number, plantId: number) =>
  one<TemplateRow>(
    db,
    `SELECT * FROM card_templates WHERE season_id = ? AND plant_id = ?
      ORDER BY FIELD(kind, 'knowledge', 'heritage', 'explorer', 'hero', 'secret') LIMIT 1`,
    [seasonId, plantId],
  );

export const ownedCard = (db: Db, userId: number, templateId: number) =>
  one<UserCardRow>(db, 'SELECT id, best_step, atk, tier, serial, earned_at FROM user_cards WHERE user_id = ? AND template_id = ?', [
    userId,
    templateId,
  ]);

/**
 * Tier shown for a card the player does not own yet (Station shadow, SignScan):
 * hero/explorer = seedling (no result yet), heritage = heritage frame, knowledge/secret = common frame (SignScan design).
 */
export function defaultTier(kind: CardKind): Tier {
  if (kind === 'heritage') return 'heritage';
  if (kind === 'knowledge' || kind === 'secret') return 'common';
  return 'seedling';
}

type ContentFields = { front_fact?: string; traits?: string; significance?: string; did_you_know?: string };

export function buildCard(
  p: {
    template: TemplateRow;
    plant: PlantRow;
    season: SeasonRow | null;
    owned: UserCardRow | null;
    lang: Lang;
  },
  s: Pick<Settings, 'languages'>,
): CardView {
  const order = langOrder(p.lang, s);
  const content = json<Partial<Record<Lang, ContentFields>>>(p.template.content, {}) ?? {};
  const field = (f: keyof ContentFields) => pickLang(order, (l) => content?.[l]?.[f]) ?? undefined;
  const plant = p.plant;
  const name = pickLang(order, (l) => (plant as any)[`name_${l}`] as string | null) ?? plant.name_th;
  const location = pickLang(order, (l) => (plant as any)[`location_${l}`] as string | null) ?? undefined;
  const seasonName = p.season ? (pickLang(order, (l) => (p.season as any)[`name_${l}`] as string | null) ?? undefined) : undefined;
  const o = p.owned;
  const card: CardView = {
    id: o ? Number(o.id) : undefined,
    templateId: Number(p.template.id),
    kind: p.template.kind,
    cardName: name,
    sci: plant.scientific,
    status: plant.status_iucn,
    cites: plant.cites,
    station: location,
    fact: field('front_fact'),
    tier: o?.tier ?? defaultTier(p.template.kind),
    atk: o?.atk ?? null,
    step: o?.best_step ?? null,
    no: p.template.card_no,
    art: p.template.art_url,
    element: plant.element,
    serial: o?.serial,
    earnedAt: o ? new Date(o.earned_at).toISOString() : undefined,
    seasonName,
    back: {
      traits: field('traits'),
      significance: field('significance'),
      status: plant.status_iucn ?? undefined,
      location,
      didYouKnow: field('did_you_know'),
    },
  };
  return card;
}

/** JSON {th:[...], en:[...], zh:[...]} → every language filled from the fallback order (null when empty everywhere). */
export function perLangList(v: unknown, s: Pick<Settings, 'languages'>): Record<Lang, string[]> | null {
  const raw = json<Partial<Record<Lang, unknown>> | null>(v, null);
  if (!raw || typeof raw !== 'object') return null;
  const list = (l: Lang) => (Array.isArray(raw[l]) ? (raw[l] as unknown[]).filter((x): x is string => typeof x === 'string' && x !== '') : []);
  if (!LANGS.some((l) => list(l).length)) return null;
  const out = {} as Record<Lang, string[]>;
  for (const l of LANGS) out[l] = pickLang(langOrder(l, s), list, (a) => a.length === 0) ?? [];
  return out;
}

/** card_templates.quiz {th:{q, choices}, en:{...}, zh:{...}, answer} → one QuizItem in the language, or undefined. */
export function quizFor(v: unknown, lang: Lang, s: Pick<Settings, 'languages'>): QuizItem[] | undefined {
  const raw = json<any>(v, null);
  if (!raw || typeof raw !== 'object') return undefined;
  const item = pickLang(langOrder(lang, s), (l) => raw[l], (x: any) => !x || typeof x.q !== 'string' || !Array.isArray(x.choices));
  const answer = Number(raw.answer);
  if (!item || !Number.isInteger(answer)) return undefined;
  return [{ q: item.q, choices: item.choices.map(String), answer }];
}

/**
 * card_templates.game_assets.items [{id, label:{th,en,zh}|string, image?, category}] → GameItem[] in the language
 * (label falls back through the language order; items without id/category/label are skipped).
 */
export function gameItems(v: unknown, lang: Lang, s: Pick<Settings, 'languages'>): GameItem[] | undefined {
  const raw = json<any>(v, null);
  const list = raw && typeof raw === 'object' && Array.isArray(raw.items) ? raw.items : null;
  if (!list) return undefined;
  const out: GameItem[] = [];
  for (const it of list) {
    if (!it || typeof it !== 'object' || typeof it.category !== 'string' || !it.category) continue;
    const label =
      typeof it.label === 'string'
        ? it.label
        : it.label && typeof it.label === 'object'
          ? pickLang(langOrder(lang, s), (l) => it.label[l], (x: unknown) => typeof x !== 'string' || !x)
          : undefined;
    if (typeof label !== 'string' || !label) continue;
    out.push({ id: String(it.id ?? out.length), label, image: typeof it.image === 'string' && it.image ? it.image : null, category: it.category });
  }
  return out.length ? out : undefined;
}

/** card_templates.game_assets {slot: url} (string values only). */
export function gameAssets(v: unknown): Record<string, string> | undefined {
  const raw = json<Record<string, unknown> | null>(v, null);
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(raw)) if (typeof val === 'string' && val) out[k] = val;
  return Object.keys(out).length ? out : undefined;
}
