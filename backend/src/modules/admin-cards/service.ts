// Shared parts of the cards & seasons back office: rows, JSON columns → editor shapes, what a card still misses,
// which pictures/items the card's games read, season progress. Reads the same JSON shapes stations/content.ts serves.
import type {
  AdminCardContent,
  AdminCardSummary,
  AdminCardTemplate,
  AdminGameItem,
  AdminPlant,
  AdminQuiz,
  AdminSeason,
  CardKind,
  GameAssetNeed,
  GameId,
  Lang,
  MascotId,
  PlantChange,
  SeasonMissingCard,
  SeasonStatus,
  TranslatedLang,
  TranslationState,
} from '@bcq/shared';
import {
  GAME_ASSET_NEEDS,
  GAME_ITEM_CATEGORIES,
  LANGS,
  STATION_FACTS,
  cardMissing,
  missingByLang,
  zonedDate,
  zonedTimeToUtc,
} from '@bcq/shared';
import { json, one, q, type Db } from '../../db';
import { conflict, notFound } from '../../lib/errors';
import { now } from '../../lib/time';
import { fallbackOptions, liveFallback } from '../stations/service';

export const TZ = 'Asia/Bangkok';

export interface TemplateDbRow {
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
  host_mascot: MascotId | null;
  mascot_lines: unknown;
  translation_reviewer: string | null;
  translation_status: unknown;
  updated_at: Date;
  // joined
  p_name_th: string;
  p_name_en: string | null;
  p_name_zh: string | null;
  p_location_th: string | null;
  p_location_en: string | null;
  p_location_zh: string | null;
  p_scientific: string;
  s_game: GameId | null;
  s_fallback: GameId | null;
  s_house_th: string | null;
  s_plant_change: PlantChange | null;
  season_status: SeasonStatus;
}

export const TEMPLATE_SQL = `
  SELECT t.*, p.name_th AS p_name_th, p.name_en AS p_name_en, p.name_zh AS p_name_zh,
         p.location_th AS p_location_th, p.location_en AS p_location_en, p.location_zh AS p_location_zh, p.scientific AS p_scientific,
         s.game_type AS s_game, NULL AS s_fallback, s.house_name_th AS s_house_th, s.plant_change AS s_plant_change,
         se.status AS season_status
    FROM card_templates t
    JOIN plants p ON p.id = t.plant_id
    JOIN seasons se ON se.id = t.season_id
    LEFT JOIN stations s ON s.id = t.station_id`;

export async function withStationFallback(db: Db, rows: TemplateDbRow[]): Promise<TemplateDbRow[]> {
  const at = now();
  return Promise.all(
    rows.map(async (r) =>
      r.station_id == null || !r.s_game ? r : { ...r, s_fallback: await liveFallback(db, Number(r.station_id), at) },
    ),
  );
}

export async function templateRow(db: Db, id: number, lock = false): Promise<TemplateDbRow | null> {
  const r = await one<TemplateDbRow>(db, `${TEMPLATE_SQL} WHERE t.id = ?${lock ? ' FOR UPDATE' : ''}`, [id]);
  return r ? (await withStationFallback(db, [r]))[0] : null;
}

export async function requireTemplate(db: Db, id: number, lock = false): Promise<TemplateDbRow> {
  const r = await templateRow(db, id, lock);
  if (!r) throw notFound('CARD_NOT_FOUND');
  return r;
}

const iso = (d: Date | string | null | undefined) => (d == null ? null : new Date(d).toISOString());
const str = (v: unknown) => (typeof v === 'string' ? v : '');

// ── JSON columns → editor shapes (every language present, empty string = not written) ──────────────────────────

export function contentOf(v: unknown): Record<Lang, AdminCardContent> {
  const raw = json<any>(v, null);
  const out = {} as Record<Lang, AdminCardContent>;
  for (const l of LANGS) {
    const c = raw && typeof raw === 'object' ? raw[l] : null;
    out[l] = {
      front_fact: str(c?.front_fact),
      traits: str(c?.traits),
      significance: str(c?.significance),
      did_you_know: str(c?.did_you_know),
    };
  }
  return out;
}

/** 3 lines per language (station_facts) or every line (mascot_lines, n = null). */
export function linesOf(v: unknown, n: number | null): Record<Lang, string[]> {
  const raw = json<any>(v, null);
  const out = {} as Record<Lang, string[]>;
  for (const l of LANGS) {
    const list = raw && typeof raw === 'object' && Array.isArray(raw[l]) ? (raw[l] as unknown[]).map(str) : [];
    out[l] = n == null ? list.filter(Boolean) : Array.from({ length: n }, (_, i) => list[i] ?? '');
  }
  return out;
}

export function quizOf(v: unknown): AdminQuiz | null {
  const raw = json<any>(v, null);
  if (!raw || typeof raw !== 'object' || !raw.th || typeof raw.th.q !== 'string') return null;
  const lang = (l: Lang) => ({
    q: str(raw[l]?.q),
    choices: Array.isArray(raw[l]?.choices)
      ? (raw[l].choices as unknown[]).map((c) => (c == null ? '' : String(c)))
      : [],
  });
  const answer = Number(raw.answer);
  return { th: lang('th'), en: lang('en'), zh: lang('zh'), answer: Number.isInteger(answer) ? answer : 0 };
}

export function assetsOf(v: unknown): { slots: Record<string, string>; items: AdminGameItem[] } {
  const raw = json<any>(v, null);
  const slots: Record<string, string> = {};
  const items: AdminGameItem[] = [];
  if (raw && typeof raw === 'object') {
    for (const [k, val] of Object.entries(raw)) if (k !== 'items' && typeof val === 'string' && val) slots[k] = val;
    if (Array.isArray(raw.items))
      for (const it of raw.items) {
        if (!it || typeof it !== 'object') continue;
        const lb = it.label;
        const label = { th: '', en: '', zh: '' } as Record<Lang, string>;
        if (typeof lb === 'string') label.th = lb;
        else if (lb && typeof lb === 'object') for (const l of LANGS) label[l] = str(lb[l]);
        items.push({
          id: String(it.id ?? items.length),
          label,
          image: typeof it.image === 'string' && it.image ? it.image : null,
          category: str(it.category),
        });
      }
  }
  return { slots, items };
}

/** Stored translation_status flags ('checked' survives until that language changes). */
export function storedTranslation(v: unknown): Partial<Record<TranslatedLang, TranslationState>> {
  const raw = json<any>(v, null);
  const out: Partial<Record<TranslatedLang, TranslationState>> = {};
  if (raw && typeof raw === 'object')
    for (const l of ['en', 'zh'] as const) if (['pending', 'done', 'checked'].includes(raw[l])) out[l] = raw[l];
  return out;
}

// ── games of a card ─────────────────────────────────────────────────────────────────────────────────────────

/** Games that read this card: station main + current fallback (shown/counted), or explorer_lens for explorer cards. */
export function cardGames(t: Pick<TemplateDbRow, 'station_id' | 'kind' | 's_game' | 's_fallback'>): GameId[] {
  if (t.station_id != null && t.s_game) return [...new Set([t.s_game, t.s_fallback].filter(Boolean) as GameId[])];
  if (t.kind === 'explorer') return ['explorer_lens'];
  return [];
}

/** Every game that may read the card (main + every allowed fallback): what the server accepts in game_assets. */
export function allowedGames(t: Pick<TemplateDbRow, 'station_id' | 'kind' | 's_game' | 's_fallback'>): GameId[] {
  if (t.station_id != null && t.s_game)
    return [
      ...new Set([
        t.s_game,
        ...(fallbackOptions(Number(t.station_id)) as GameId[]),
        ...(t.s_fallback ? [t.s_fallback] : []),
      ]),
    ];
  return cardGames(t);
}

export const needsOf = (games: GameId[]): GameAssetNeed[] => GAME_ASSET_NEEDS.filter((n) => games.includes(n.game));

export function slotsOf(games: GameId[]): { image: Set<string>; points: Set<string> } {
  const image = new Set<string>();
  const points = new Set<string>();
  for (const n of needsOf(games)) for (const s of n.slots) (n.kind === 'points' ? points : image).add(s);
  return { image, points };
}

export function categoriesOf(games: GameId[]): Partial<Record<GameId, readonly string[]>> {
  const out: Partial<Record<GameId, readonly string[]>> = {};
  for (const g of games) if (GAME_ITEM_CATEGORIES[g]) out[g] = GAME_ITEM_CATEGORIES[g];
  return out;
}

/** Distinct pictures needed (by first slot) and how many have one. */
export function assetProgress(games: GameId[], slots: Record<string, string>) {
  const seen = new Map<string, boolean>();
  for (const n of needsOf(games)) {
    const filled = n.slots.some((s) => !!slots[s]);
    seen.set(n.slots[0], (seen.get(n.slots[0]) ?? false) || filled);
  }
  return { needed: seen.size, filled: [...seen.values()].filter(Boolean).length };
}

// ── completeness ────────────────────────────────────────────────────────────────────────────────────────────

type CardTexts = Pick<
  TemplateDbRow,
  | 'kind'
  | 'station_id'
  | 'content'
  | 'station_facts'
  | 'quiz'
  | 'mascot_lines'
  | 'p_name_th'
  | 'p_name_en'
  | 'p_name_zh'
  | 'p_location_th'
  | 'p_location_en'
  | 'p_location_zh'
>;

export function missingOf(t: CardTexts): string[] {
  return cardMissing({
    kind: t.kind,
    station: t.station_id != null,
    names: { th: t.p_name_th, en: t.p_name_en, zh: t.p_name_zh },
    places: { th: t.p_location_th, en: t.p_location_en, zh: t.p_location_zh },
    content: contentOf(t.content),
    quiz: quizOf(t.quiz),
    facts: linesOf(t.station_facts, STATION_FACTS),
    lines: linesOf(t.mascot_lines, null),
  });
}

export function translationOf(
  t: TemplateDbRow,
  missing = missingByLang(missingOf(t)),
): Record<TranslatedLang, TranslationState> {
  const stored = storedTranslation(t.translation_status);
  const st = (l: TranslatedLang): TranslationState =>
    missing[l] > 0 ? 'pending' : stored[l] === 'checked' ? 'checked' : 'done';
  return { en: st('en'), zh: st('zh') };
}

export function toSummary(t: TemplateDbRow): AdminCardSummary {
  const missing = missingOf(t);
  const { slots } = assetsOf(t.game_assets);
  return {
    id: Number(t.id),
    season_id: Number(t.season_id),
    plant_id: Number(t.plant_id),
    plant_name_th: t.p_name_th,
    scientific: t.p_scientific,
    station_id: t.station_id == null ? null : Number(t.station_id),
    kind: t.kind,
    card_no: t.card_no,
    art_url: t.art_url,
    translation: translationOf(t, missingByLang(missing)),
    missing,
    assets: assetProgress(cardGames(t), slots),
    updated_at: iso(t.updated_at)!,
  };
}

export async function toTemplate(db: Db, t: TemplateDbRow): Promise<AdminCardTemplate> {
  const plant = await one<AdminPlant>(db, 'SELECT * FROM plants WHERE id = ?', [t.plant_id]);
  const games = cardGames(t);
  const sid = t.station_id == null ? null : Number(t.station_id);
  return {
    ...toSummary(t),
    season_status: t.season_status,
    plant: toPlant(plant!),
    station:
      sid != null && t.s_game
        ? {
            id: sid,
            house_name_th: t.s_house_th ?? '',
            game: t.s_game,
            fallback_game: t.s_fallback!,
            fallback_options: fallbackOptions(sid) as GameId[],
            plant_change: t.s_plant_change!,
          }
        : null,
    content: contentOf(t.content),
    station_facts: linesOf(t.station_facts, STATION_FACTS),
    quiz: quizOf(t.quiz),
    host_mascot: t.host_mascot,
    mascot_lines: linesOf(t.mascot_lines, null),
    game_assets: assetsOf(t.game_assets),
    games,
    needs: needsOf(games),
    item_categories: categoriesOf(allowedGames(t)),
    translation_reviewer: t.translation_reviewer,
    locked: { structure: t.season_status !== 'draft', content: t.season_status === 'ended' },
  };
}

export function toPlant(r: any): AdminPlant {
  return {
    id: Number(r.id),
    name_th: r.name_th,
    name_en: r.name_en ?? null,
    name_zh: r.name_zh ?? null,
    scientific: r.scientific,
    family: r.family ?? null,
    status_iucn: r.status_iucn ?? null,
    cites: r.cites ?? null,
    element: r.element ?? null,
    default_role: r.default_role,
    location_th: r.location_th ?? null,
    location_en: r.location_en ?? null,
    location_zh: r.location_zh ?? null,
  };
}

// ── seasons ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface SeasonDbRow {
  id: number;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  starts_at: Date;
  ends_at: Date;
  status: SeasonStatus;
  created_at: Date;
}

/** First instant of a Bangkok calendar day / last millisecond of it. */
export const dayStart = (ymd: string) => zonedTimeToUtc(ymd, '00:00', TZ);
export const dayEnd = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  return new Date(zonedTimeToUtc(next, '00:00', TZ).getTime() - 1);
};

export async function requireSeason(db: Db, id: number, lock = false): Promise<SeasonDbRow> {
  const s = await one<SeasonDbRow>(db, `SELECT * FROM seasons WHERE id = ?${lock ? ' FOR UPDATE' : ''}`, [id]);
  if (!s) throw notFound('SEASON_NOT_FOUND');
  return s;
}

/** 409 when the season of a change is over (everything read-only) or, for structure changes, no longer a draft. */
export function guardSeason(status: SeasonStatus, what: 'content' | 'structure') {
  if (status === 'ended') throw conflict('SEASON_ENDED', 'The season has ended: its cards are read-only');
  if (what === 'structure' && status !== 'draft')
    throw conflict('SEASON_LIVE', 'Plants and card numbers are fixed once the season is live');
}

const TEXT_COLUMNS = `t.station_id, t.kind, t.content, t.station_facts, t.quiz, t.mascot_lines,
                p.name_th AS p_name_th, p.name_en AS p_name_en, p.name_zh AS p_name_zh,
                p.location_th AS p_location_th, p.location_en AS p_location_en, p.location_zh AS p_location_zh`;

export async function completeCardIds(db: Db, ids: number[]): Promise<Set<number>> {
  if (!ids.length) return new Set();
  const rows = await q<CardTexts & { id: number }>(
    db,
    `SELECT t.id, ${TEXT_COLUMNS} FROM card_templates t JOIN plants p ON p.id = t.plant_id WHERE t.id IN (?)`,
    [ids],
  );
  return new Set(rows.filter((r) => !missingOf(r).length).map((r) => Number(r.id)));
}

interface SeasonCardRow extends CardTexts {
  id: number;
  season_id: number;
  plant_id: number;
  card_no: string;
}

const SEASONS_MAX = 100;

export async function seasonStates(
  db: Db,
  at: Date,
  onlyId?: number,
): Promise<{ season: AdminSeason; incomplete: SeasonMissingCard[] }[]> {
  const seasons = await q<SeasonDbRow>(
    db,
    `SELECT * FROM seasons${onlyId ? ' WHERE id = ?' : ''} ORDER BY starts_at DESC, id DESC LIMIT ${SEASONS_MAX}`,
    onlyId ? [onlyId] : [],
  );
  if (!seasons.length) return [];
  const totals = await q<{ season_id: number; total: number }>(
    db,
    'SELECT season_id, COUNT(*) AS total FROM card_templates WHERE season_id IN (?) GROUP BY season_id',
    [seasons.map((s) => Number(s.id))],
  );
  const open = seasons.filter((s) => s.status !== 'ended').map((s) => Number(s.id));
  const cards = open.length
    ? await q<SeasonCardRow>(
        db,
        `SELECT t.id, t.season_id, t.plant_id, t.card_no, ${TEXT_COLUMNS}
           FROM card_templates t JOIN plants p ON p.id = t.plant_id
          WHERE t.season_id IN (?) ORDER BY t.station_id IS NULL, t.station_id, t.card_no, t.id`,
        [open],
      )
    : [];
  const placed = open.length
    ? await q<{ season_id: number; station_id: number; plant_id: number; card_template_id: number | null }>(
        db,
        'SELECT season_id, station_id, plant_id, card_template_id FROM season_stations WHERE season_id IN (?)',
        [open],
      )
    : [];
  const stations = (await q<{ id: number }>(db, 'SELECT id FROM stations ORDER BY id')).map((s) => Number(s.id));

  return seasons.map((s) => {
    const id = Number(s.id);
    const ended = s.status === 'ended';
    const total = Number(totals.find((t) => Number(t.season_id) === id)?.total ?? 0);
    const own = cards.filter((c) => Number(c.season_id) === id);
    const incomplete = own
      .map((c) => ({
        id: Number(c.id),
        card_no: c.card_no,
        plant_name_th: c.p_name_th,
        station_id: c.station_id == null ? null : Number(c.station_id),
        missing: missingOf(c),
      }))
      .filter((c) => c.missing.length > 0);
    const hasCard = (station: number) => {
      const at = placed.find((p) => Number(p.season_id) === id && Number(p.station_id) === station);
      return Boolean(at && stationCard(own, at));
    };
    const empty = ended ? [] : stations.filter((n) => !hasCard(n));
    const blockers: string[] = [];
    if (empty.length) blockers.push('STATION_WITHOUT_PLANT');
    if (total === 0 || incomplete.length) blockers.push('CARDS_INCOMPLETE');
    if (new Date(s.ends_at).getTime() <= at.getTime()) blockers.push('ENDED_IN_PAST');
    return {
      season: {
        id,
        name_th: s.name_th,
        name_en: s.name_en,
        name_zh: s.name_zh,
        start_date: zonedDate(new Date(s.starts_at), TZ),
        end_date: zonedDate(new Date(s.ends_at), TZ),
        starts_at: iso(s.starts_at)!,
        ends_at: iso(s.ends_at)!,
        status: s.status,
        created_at: iso(s.created_at)!,
        stations: { total: stations.length, without_card: empty },
        cards: { total, complete: ended ? null : total - incomplete.length },
        blockers: s.status === 'draft' ? blockers : [],
      },
      incomplete,
    };
  });
}

export const seasonViews = async (db: Db, at: Date, onlyId?: number): Promise<AdminSeason[]> =>
  (await seasonStates(db, at, onlyId)).map((x) => x.season);

export function stationCard<T extends { id: number; plant_id: number; station_id: number | null }>(
  cards: T[],
  at: { station_id: number; plant_id: number; card_template_id: number | null },
): T | undefined {
  return cards.find((c) =>
    at.card_template_id != null
      ? Number(c.id) === Number(at.card_template_id)
      : Number(c.plant_id) === Number(at.plant_id) && Number(c.station_id) === Number(at.station_id),
  );
}

/** Default season of the back office lists: the newest one. */
export async function newestSeasonId(db: Db): Promise<number | null> {
  const r = await one<{ id: number }>(db, 'SELECT id FROM seasons ORDER BY starts_at DESC, id DESC LIMIT 1');
  return r ? Number(r.id) : null;
}
