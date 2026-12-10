// Decks (04 §9.1, §9.8): 5 slots of owned hero/explorer cards, borrowed seedlings for empty slots.
// ATK and habitat are always read from the DB (user_cards + plants), never from the client.
import type { BotLevel, DeckResponse, DuelCardView, DuelSlotCard, I18nText, Tier } from '@bcq/shared';
import { botDeckPlan, checkDeck, deckElements, defaultDeckIds, seededRandom } from '@bcq/shared';
import { exec, json, one, q, type Db } from '../../db';
import { bad } from '../../lib/errors';
import { now } from '../../lib/time';
import { contentSeason, i18n } from '../stations/content';
import { rulesView, type DuelConfig } from './config';

interface OwnedRow {
  id: number;
  atk: number | null;
  tier: Tier | null;
  template_id: number;
  kind: string;
  card_no: string;
  art_url: string | null;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  scientific: string;
  element: 'forest' | 'water' | 'dry' | null;
}

const isDuelable = (r: OwnedRow) => (r.kind === 'hero' || r.kind === 'explorer') && r.atk != null && Number(r.atk) > 0;

function view(r: OwnedRow): DuelCardView {
  return {
    card_id: Number(r.id),
    seedling: false,
    template_id: Number(r.template_id),
    kind: r.kind as 'hero' | 'explorer',
    name: i18n(r.name_th, r.name_en, r.name_zh) as I18nText,
    sci: r.scientific,
    no: r.card_no,
    art: r.art_url,
    tier: r.tier,
    atk: Number(r.atk ?? 0),
    element: r.element,
  };
}

export const seedlingCard = (c: DuelConfig): DuelCardView => ({
  card_id: null,
  seedling: true,
  template_id: null,
  kind: null,
  name: null,
  sci: null,
  no: null,
  art: null,
  tier: null,
  atk: c.duel.borrowed_atk,
  element: null,
});

/** Every card the player owns (any season), with what a duel needs. */
async function ownedCards(db: Db, userId: number): Promise<OwnedRow[]> {
  return q<OwnedRow>(
    db,
    `SELECT uc.id, uc.atk, uc.tier, uc.template_id, t.kind, t.card_no, t.art_url,
            p.name_th, p.name_en, p.name_zh, p.scientific, p.element
       FROM user_cards uc
       JOIN card_templates t ON t.id = uc.template_id
       JOIN plants p ON p.id = t.plant_id
      WHERE uc.user_id = ?`,
    [userId],
  );
}

/** Duelable cards, strongest first. */
async function duelPool(db: Db, userId: number) {
  const all = await ownedCards(db, userId);
  const pool = all.filter(isDuelable).sort((a, b) => Number(b.atk) - Number(a.atk) || Number(a.id) - Number(b.id));
  return { all, pool };
}

export interface LoadedDeck {
  saved: boolean;
  ids: (number | null)[];
  cards: DuelSlotCard[];
  pool: DuelCardView[];
}

/** The player's deck as live cards; a saved id that is no longer duelable becomes a seedling. */
export async function loadDeck(db: Db, userId: number, c: DuelConfig): Promise<LoadedDeck> {
  const { pool } = await duelPool(db, userId);
  const byId = new Map(pool.map((r) => [Number(r.id), r]));
  const row = await one<{ card_ids: unknown }>(db, 'SELECT card_ids FROM decks WHERE user_id = ?', [userId]);
  const raw = row ? json<unknown>(row.card_ids, []) : null;
  let ids: (number | null)[];
  if (Array.isArray(raw)) {
    const seen = new Set<number>();
    ids = raw.slice(0, c.duel.turns).map((x) => {
      const id = typeof x === 'number' && byId.has(x) && !seen.has(x) ? x : null;
      if (id != null) seen.add(id);
      return id;
    });
    while (ids.length < c.duel.turns) ids.push(null);
  } else {
    ids = defaultDeckIds(
      pool.map((r) => ({ id: Number(r.id), atk: Number(r.atk) })),
      c.duel,
    );
  }
  const cards = ids.map((id, slot) => ({ ...(id != null ? view(byId.get(id)!) : seedlingCard(c)), slot }));
  return { saved: Array.isArray(raw), ids, cards, pool: pool.map(view) };
}

export function deckResponse(d: LoadedDeck, c: DuelConfig): DeckResponse {
  const inDeck = new Set(d.ids.filter((x): x is number => x != null));
  return {
    saved: d.saved,
    deck: d.cards,
    card_ids: d.ids,
    total_atk: d.cards.reduce((n, x) => n + x.atk, 0),
    elements: deckElements(d.cards),
    pool: d.pool.map((p) => ({ ...p, in_deck: inDeck.has(Number(p.card_id)) })),
    rules: rulesView(c),
  };
}

/** PUT /me/deck: validate against the DB and save. Throws 400 DECK_* with details.card_id. */
export async function saveDeck(db: Db, userId: number, ids: (number | null)[], c: DuelConfig): Promise<void> {
  const { all, pool } = await duelPool(db, userId);
  const owned = new Set(all.map((r) => Number(r.id)));
  const duelable = new Set(pool.map((r) => Number(r.id)));
  const r = checkDeck(ids, owned, duelable, c.duel);
  if (!r.ok) throw bad(r.code, undefined, r.card_id != null ? { card_id: r.card_id } : undefined);
  await exec(
    db,
    `INSERT INTO decks (user_id, card_ids) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE card_ids = VALUES(card_ids)`,
    [userId, JSON.stringify(r.ids)],
  );
}

interface BotPlantRow {
  template_id: number;
  kind: string;
  card_no: string;
  art_url: string | null;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  scientific: string;
  element: 'forest' | 'water' | 'dry' | null;
}

/**
 * Bot deck: mirrors the player's deck slot by slot (botDeckPlan): seedlings stay seedlings, every card becomes a
 * card of the same tier on a random duelable plant of the current season with ATK × bot_atk_pct[level] %.
 */
export async function botDeck(db: Db, player: DuelSlotCard[], level: BotLevel, seed: number, c: DuelConfig): Promise<DuelSlotCard[]> {
  const season = await contentSeason(db, now());
  const plants = await q<BotPlantRow>(
    db,
    `SELECT t.id AS template_id, t.kind, t.card_no, t.art_url, p.name_th, p.name_en, p.name_zh, p.scientific, p.element
       FROM card_templates t JOIN plants p ON p.id = t.plant_id
      WHERE t.season_id = ? AND t.kind IN ('hero','explorer') AND p.element IS NOT NULL
      ORDER BY t.id`,
    [season],
  );
  const plan = botDeckPlan(player, level, plants.length, c.live, c.duel, seededRandom(seed));
  return plan.map((p, slot) => {
    if (p.seedling || p.plantIndex == null) return { ...seedlingCard(c), slot };
    const r = plants[p.plantIndex];
    return {
      card_id: null,
      seedling: false,
      template_id: Number(r.template_id),
      kind: r.kind as 'hero' | 'explorer',
      name: i18n(r.name_th, r.name_en, r.name_zh) as I18nText,
      sci: r.scientific,
      no: r.card_no,
      art: r.art_url,
      tier: p.tier,
      atk: p.atk,
      element: r.element,
      slot,
    };
  });
}
