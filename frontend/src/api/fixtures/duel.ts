// Fixture: duel REST with the design's sample values.
// DeckBuilder.dc.html / DuelLobby.dc.html: deck 5/5 = ปาล์มเจ้าเมืองถลาง 2,000 · ถังทอง 1,750 · พลูช้าง 1,500 · หญ้าต้น 1,000
// · ต้นกล้ายืม 300 (ATK 6,550, ป่า 2 · น้ำ 0 · แล้ง 2). DuelHistory.dc.html: 3 wins, 1 loss, GP today 20/30, trophy
// "first win" only, recent ต้นกล้าจอมซ่า 3-1 (random) · น้องพฤกษ์ 1-3 (hard bot) · มะปราง 3-2 (tiebreak) · ภูผา 3-0 (friend).
// PUT /me/deck is kept in memory for the session so DeckBuilder can be tried in fixture mode.
import type {
  DeckResponse,
  DuelCardView,
  DuelHistoryItem,
  DuelHistoryResponse,
  DuelMatchDetail,
  DuelRulesView,
  DuelSlotCard,
  DuelTurnView,
} from '@bcq/shared';
import { deckElements } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { ApiError } from '../client';
import type { FixtureRoute } from './index';

const RULES: DuelRulesView = {
  turns: 5,
  wins_needed: 3,
  pick_seconds: 10,
  reveal_seconds: 3,
  result_seconds: 4,
  habitat_bonus: true,
  bonus_pct: 20,
  beats: { forest: 'water', water: 'dry', dry: 'forest' },
  match_atk_band_pct: 15,
  borrowed_atk: 300,
  queue_wait_seconds: 30,
  room_ttl_minutes: 10,
  disconnect_turn_seconds: 15,
  missed_turns_to_lose: 2,
  max_sudden_death_turns: 3,
  stickers: [1, 2, 3, 4, 5, 6],
  sticker_cooldown_ms: 1500,
  duel_win_gp: 10,
  duel_daily_cap: 30,
};

const POOL: DuelCardView[] = [
  { card_id: 101, seedling: false, template_id: 12, kind: 'hero', name: { th: 'ปาล์มเจ้าเมืองถลาง', en: 'Kerriodoxa palm', zh: '白象棕' }, sci: 'Kerriodoxa elegans', no: 'No.08/10', art: IMG.card_kerriodoxa_palm, tier: 'legend', atk: 2000, element: 'forest' },
  { card_id: 102, seedling: false, template_id: 4, kind: 'hero', name: { th: 'ถังทอง', en: 'Golden barrel cactus', zh: '金琥' }, sci: 'Kroenleinia grusonii', no: 'No.07/10', art: IMG.card_golden_barrel, tier: 'epic', atk: 1750, element: 'dry' },
  { card_id: 103, seedling: false, template_id: 13, kind: 'hero', name: { th: 'พลูช้าง', en: 'Siamese vanilla', zh: '暹罗香荚兰' }, sci: 'Vanilla siamensis', no: 'No.09/10', art: IMG.card_vanilla_siamensis, tier: 'rare', atk: 1500, element: 'forest' },
  { card_id: 104, seedling: false, template_id: 3, kind: 'explorer', name: { th: 'หญ้าต้น', en: 'Grass tree', zh: '黄脂木' }, sci: 'Xanthorrhoea sp.', no: 'E1/03', art: IMG.grasstree, tier: 'common', atk: 1000, element: 'dry' },
];

const seedling = (): DuelCardView => ({ card_id: null, seedling: true, template_id: null, kind: null, name: null, sci: null, no: null, art: null, tier: null, atk: RULES.borrowed_atk, element: null });

let savedIds: (number | null)[] = [101, 102, 103, 104, null];

function deck(saved = true): DeckResponse {
  const ids = [...savedIds];
  while (ids.length < RULES.turns) ids.push(null);
  const cards: DuelSlotCard[] = ids.map((id, slot) => ({ ...(id == null ? seedling() : POOL.find((c) => c.card_id === id)!), slot }));
  const inDeck = new Set(ids);
  return {
    saved,
    deck: cards,
    card_ids: ids,
    total_atk: cards.reduce((n, c) => n + c.atk, 0),
    elements: deckElements(cards),
    pool: POOL.map((c) => ({ ...c, in_deck: inDeck.has(c.card_id) })),
    rules: RULES,
  };
}

function putDeck(body: { card_ids?: unknown }) {
  const raw = body?.card_ids;
  if (!Array.isArray(raw) || raw.some((x) => x !== null && typeof x !== 'number')) throw new ApiError('VALIDATION', 400);
  if (raw.length > RULES.turns) throw new ApiError('DECK_SIZE', 400);
  const ids = raw as (number | null)[];
  const real = ids.filter((x): x is number => x != null);
  const dup = real.find((x, i) => real.indexOf(x) !== i);
  if (dup != null) throw new ApiError('DECK_DUPLICATE', 400, undefined, { card_id: dup });
  const missing = real.find((x) => !POOL.some((c) => c.card_id === x));
  if (missing != null) throw new ApiError('DECK_CARD_NOT_OWNED', 400, undefined, { card_id: missing });
  savedIds = ids;
  return deck(true);
}

const MIN = 60_000;
const ago = (min: number) => new Date(Date.now() - min * MIN).toISOString();

const RECENT: DuelHistoryItem[] = [
  { match_id: 41, mode: 'random', bot_level: null, opponent: { nickname: 'ต้นกล้าจอมซ่า', is_bot: false, bot_level: null }, result: 'win', score: '3-1', sudden_death: false, end_reason: 'score', gp_awarded: 10, ended_at: ago(12) },
  { match_id: 40, mode: 'bot', bot_level: 'hard', opponent: { nickname: 'น้องพฤกษ์', is_bot: true, bot_level: 'hard' }, result: 'lose', score: '1-3', sudden_death: false, end_reason: 'score', gp_awarded: 0, ended_at: ago(25) },
  { match_id: 39, mode: 'random', bot_level: null, opponent: { nickname: 'มะปราง', is_bot: false, bot_level: null }, result: 'win', score: '3-2', sudden_death: true, end_reason: 'score', gp_awarded: 10, ended_at: ago(40) },
  { match_id: 38, mode: 'friend', bot_level: null, opponent: { nickname: 'ภูผา', is_bot: false, bot_level: null }, result: 'win', score: '3-0', sudden_death: false, end_reason: 'score', gp_awarded: 10, ended_at: ago(55) },
];

function history(limit: number): DuelHistoryResponse {
  return {
    stats: { played: 4, wins: 3, losses: 1, draws: 0 },
    gp_today: { earned: 20, cap: RULES.duel_daily_cap, left: 10 },
    trophies: [
      { id: 'first_win', earned: true, earned_at: ago(55) },
      { id: 'beat_hard_bot', earned: false, earned_at: null },
      { id: 'win_streak_3', earned: false, earned_at: null },
    ],
    recent: RECENT.slice(0, limit),
    active: null,
  };
}

/** Opponent cards for the turns (no card ids: not the player's). */
const OPP: DuelCardView[] = [
  { card_id: null, seedling: false, template_id: 16, kind: 'hero', name: { th: 'บัวกระด้ง', en: 'Giant water lily', zh: '亚马逊王莲' }, sci: 'Victoria amazonica', no: 'No.10/10', art: IMG.card_victoria_lily, tier: 'epic', atk: 1700, element: 'water' },
  { card_id: null, seedling: false, template_id: 9, kind: 'hero', name: { th: 'ใบสีทอง', en: 'Golden-leaf phanera', zh: '金叶羊蹄甲' }, sci: 'Phanera aureifolia', no: 'No.09/10', art: IMG.card_phanera_golden_leaf, tier: 'rare', atk: 1900, element: 'forest' },
  seedling(),
  { card_id: null, seedling: false, template_id: 4, kind: 'hero', name: { th: 'ถังทอง', en: 'Golden barrel cactus', zh: '金琥' }, sci: 'Kroenleinia grusonii', no: 'No.07/10', art: IMG.card_golden_barrel, tier: 'rare', atk: 1200, element: 'dry' },
  { card_id: null, seedling: false, template_id: 13, kind: 'hero', name: { th: 'พลูช้าง', en: 'Siamese vanilla', zh: '暹罗香荚兰' }, sci: 'Vanilla siamensis', no: 'No.09/10', art: IMG.card_vanilla_siamensis, tier: 'common', atk: 1100, element: 'forest' },
];

function bonus(a: DuelCardView, b: DuelCardView) {
  return !!a.element && !!b.element && RULES.beats[a.element] === b.element;
}

/** Turns that reproduce the score of a match: wins first, then losses, draws; my deck vs OPP slot by slot. */
function turnsFor(m: DuelHistoryItem): DuelTurnView[] {
  const [mine, theirs] = m.score.split('-').map(Number);
  const results: ('win' | 'lose' | 'draw')[] = [];
  for (let i = 0; i < Math.max(mine, theirs) * 2; i++) {
    const w = results.filter((r) => r === 'win').length;
    const l = results.filter((r) => r === 'lose').length;
    if (w === mine && l === theirs) break;
    results.push(i % 2 === 0 ? (w < mine ? 'win' : 'lose') : l < theirs ? 'lose' : 'win');
  }
  // tiebreak: 2-2 + a drawn turn after 5 turns, the 6th decides
  if (m.sudden_death && results.length === RULES.turns) results.splice(RULES.turns - 1, 0, 'draw');
  const cards = deck().deck;
  return results.map((result, i) => {
    const me: DuelSlotCard = { ...cards[i % cards.length] };
    const op: DuelSlotCard = { ...OPP[i % OPP.length], slot: i };
    const myAtk = Math.round(me.atk * (bonus(me, op) ? 1 + RULES.bonus_pct / 100 : 1));
    const opAtk = Math.round(op.atk * (bonus(op, me) ? 1 + RULES.bonus_pct / 100 : 1));
    const sd = m.sudden_death && i === results.length - 1;
    return {
      no: i + 1,
      sudden_death: sd,
      result,
      you: { card: me, atk_final: result === 'win' ? Math.max(myAtk, opAtk + 50) : myAtk, bonus: bonus(me, op), random: false, forfeit: false },
      opponent: { card: op, atk_final: result === 'lose' ? Math.max(opAtk, myAtk + 50) : opAtk, bonus: bonus(op, me), random: i === 2, forfeit: false },
    };
  });
}

export const routes: FixtureRoute[] = [
  ['GET', '/me/deck', () => deck()],
  ['PUT', '/me/deck', (_p, body) => putDeck(body)],
  ['GET', '/me/duels', (_p, _b, q) => history(Math.min(50, Number(q.get('limit') ?? 20) || 20))],
  [
    'GET',
    '/me/duels/:id',
    ({ id }) => {
      const m = RECENT.find((x) => String(x.match_id) === id);
      if (!m) throw new ApiError('DUEL_NOT_FOUND', 404);
      const d: DuelMatchDetail = { ...m, status: 'finished', turns: turnsFor(m), gp_today: history(1).gp_today };
      return d;
    },
  ],
];
