// Player cards (04 §3 §5): serials, earning/upgrading from plays, cards from plant signs, the season set
// (all species → secret card + set bonus), run bonuses, collection/detail views and the once-per-card bonus quiz.
import type { PoolConnection } from 'mysql2/promise';
import type {
  CardDetailResponse,
  CardKind,
  CardView,
  CollectionResponse,
  Lang,
  Mode,
  QuizAnswerResponse,
  QuizItem,
  QuizQuestion,
  Settings,
  Tier,
} from '@bcq/shared';
import { atkFor, capped, cardSerial, runBonuses, runScore, serialSlot, tierForStep, zonedDate } from '@bcq/shared';
import { exec, one, q, tx, type Db } from '../../db';
import { bad, conflict, notFound } from '../../lib/errors';
import { addGp, balance, sumFor, type LedgerReason } from '../../lib/ledger';
import { tz } from '../../settings';
import { stationsTotal } from '../runs/service';
import { buildCard, i18n, quizFor, templateById, type PlantRow, type TemplateRow, type UserCardRow } from '../stations/content';

export interface CardRow extends UserCardRow {
  user_id: number;
  template_id: number;
  season_id: number;
  best_play_id: number | null;
  run_id: number | null;
  upgraded_at: Date | null;
}

const CARD_COLS = 'id, user_id, template_id, season_id, best_step, atk, tier, serial, best_play_id, run_id, earned_at, upgraded_at';

// ── serials and earning ──────────────────────────────────────────────────────────────────────

/**
 * Next serial for a template, e.g. BCQ27-07-000123 (year-slot-sequence, 04 §3).
 * year = Bangkok calendar year of `at`; the sequence counts per prefix. The caller locks the template row
 * first (lockTemplate) so two players never get the same number.
 */
async function nextSerial(conn: PoolConnection, tpl: Pick<TemplateRow, 'card_no'>, at: Date, s: Settings): Promise<string> {
  const year = Number(zonedDate(at, tz(s)).slice(0, 4));
  const slot = serialSlot(tpl.card_no);
  const prefix = cardSerial(year, slot, 0).slice(0, -6);
  const last = await one<{ serial: string }>(conn, 'SELECT serial FROM user_cards WHERE serial LIKE ? ORDER BY serial DESC LIMIT 1', [
    `${prefix}%`,
  ]);
  const seq = last ? (Number(last.serial.slice(prefix.length)) || 0) + 1 : 1;
  return cardSerial(year, slot, seq);
}

const lockTemplate = (conn: PoolConnection, templateId: number) =>
  exec(conn, 'SELECT id FROM card_templates WHERE id = ? FOR UPDATE', [templateId]);

async function insertCard(
  conn: PoolConnection,
  c: {
    userId: number;
    tpl: Pick<TemplateRow, 'id' | 'card_no' | 'season_id'>;
    at: Date;
    s: Settings;
    step: number | null;
    atk: number | null;
    tier: Tier | null;
    playId: number | null;
    runId: number | null;
  },
): Promise<number> {
  await lockTemplate(conn, Number(c.tpl.id));
  const serial = await nextSerial(conn, c.tpl, c.at, c.s);
  const r = await exec(
    conn,
    `INSERT INTO user_cards (user_id, template_id, season_id, best_step, atk, tier, serial, best_play_id, run_id, earned_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [c.userId, c.tpl.id, c.tpl.season_id, c.step, c.atk, c.tier, serial, c.playId, c.runId, c.at],
  );
  return r.insertId;
}

/**
 * The card a station play gives: created on the first play (with a serial), afterwards upgraded only when the
 * play is better (shouldUpgrade: higher ATK, or higher step for the heritage card) — never downgraded.
 */
export async function upsertPlayCard(
  conn: PoolConnection,
  p: {
    userId: number;
    tpl: TemplateRow;
    runId: number;
    playId: number;
    step: number;
    atk: number | null;
    tier: Tier;
    at: Date;
    s: Settings;
    better: (current: { atk: number | null; step: number | null }) => boolean;
  },
): Promise<{ cardId: number; upgraded: boolean }> {
  const cur = await one<{ id: number; best_step: number | null; atk: number | null }>(
    conn,
    'SELECT id, best_step, atk FROM user_cards WHERE user_id = ? AND template_id = ? FOR UPDATE',
    [p.userId, p.tpl.id],
  );
  if (!cur) {
    const id = await insertCard(conn, { ...p, playId: p.playId, runId: p.runId });
    return { cardId: id, upgraded: true };
  }
  const current = { atk: cur.atk == null ? null : Number(cur.atk), step: cur.best_step == null ? null : Number(cur.best_step) };
  if (!p.better(current)) return { cardId: Number(cur.id), upgraded: false };
  await exec(conn, 'UPDATE user_cards SET best_step = ?, atk = ?, tier = ?, best_play_id = ?, run_id = ?, upgraded_at = ? WHERE id = ?', [
    p.step,
    p.atk,
    p.tier,
    p.playId,
    p.runId,
    p.at,
    cur.id,
  ]);
  return { cardId: Number(cur.id), upgraded: true };
}

/** Kinds a plant sign gives as a card (04 §3: knowledge 9, heritage 3 from signs; the station-6 heritage card comes from its game). */
export const signGivesCard = (tpl: Pick<TemplateRow, 'kind' | 'station_id'>) =>
  (tpl.kind === 'knowledge' || tpl.kind === 'heritage') && tpl.station_id == null;

/** Card from a plant sign scan (no step/ATK). Returns true when it was created now. */
export async function grantSignCard(conn: PoolConnection, p: { userId: number; tpl: TemplateRow; at: Date; s: Settings }): Promise<boolean> {
  if (!signGivesCard(p.tpl)) return false;
  const have = await one(conn, 'SELECT id FROM user_cards WHERE user_id = ? AND template_id = ? FOR UPDATE', [p.userId, p.tpl.id]);
  if (have) return false;
  // tier: heritage frame for heritage cards; knowledge cards keep NULL (shown with the default frame)
  const tier: Tier | null = p.tpl.kind === 'heritage' ? 'heritage' : null;
  await insertCard(conn, { userId: p.userId, tpl: p.tpl, at: p.at, s: p.s, step: null, atk: null, tier, playId: null, runId: null });
  return true;
}

// ── bonuses (04 §5: complete 10 / step 10 everywhere once per run, all species once per season) ──────────────

export interface BonusOut {
  kind: 'complete_bonus' | 'perfect_bonus' | 'set_bonus';
  gp: number;
}

/** Distinct species (plants) the player holds in the season vs. in the season, the secret card left out. */
export async function speciesProgress(db: Db, userId: number, seasonId: number) {
  const r = await one<{ have: number; total: number }>(
    db,
    `SELECT (SELECT COUNT(DISTINCT t.plant_id) FROM user_cards uc JOIN card_templates t ON t.id = uc.template_id
              WHERE uc.user_id = ? AND t.season_id = ? AND t.kind <> 'secret') AS have,
            (SELECT COUNT(DISTINCT plant_id) FROM card_templates WHERE season_id = ? AND kind <> 'secret') AS total`,
    [userId, seasonId, seasonId],
  );
  return { have: Number(r?.have ?? 0), total: Number(r?.total ?? 0) };
}

const hasLedger = async (db: Db, userId: number, reason: LedgerReason, refType: string, refId: number) =>
  !!(await one(db, 'SELECT id FROM gp_ledger WHERE user_id = ? AND reason = ? AND ref_type = ? AND ref_id = ? LIMIT 1', [
    userId,
    reason,
    refType,
    refId,
  ]));

/**
 * Gives every bonus that is due and not given yet, inside the caller's transaction (idempotent).
 * Run bonuses need `run`; the set bonus also hands out the season's secret card(s).
 * `note` ties the ledger rows to their cause (e.g. "play:123") so a repeated request can report them again.
 */
export async function awardBonuses(
  conn: PoolConnection,
  p: { userId: number; seasonId: number; run: { id: number } | null; at: Date; s: Settings; note: string },
): Promise<BonusOut[]> {
  const steps = p.run
    ? await q<{ station_id: number; best: number }>(
        conn,
        `SELECT station_id, MAX(step) AS best FROM plays
          WHERE run_id = ? AND station_id IS NOT NULL AND review_status <> 'voided' GROUP BY station_id`,
        [p.run.id],
      )
    : [];
  const species = await speciesProgress(conn, p.userId, p.seasonId);
  const setGiven = !!(await one(conn, "SELECT id FROM gp_ledger WHERE user_id = ? AND reason = 'set_bonus' AND season_id = ? LIMIT 1", [
    p.userId,
    p.seasonId,
  ]));
  const due = runBonuses(
    {
      stationsPassed: steps.length,
      totalStations: p.run ? await stationsTotal(conn) : Number.POSITIVE_INFINITY,
      stationSteps: steps.map((r) => Number(r.best)),
      speciesCollected: species.have,
      speciesInSeason: species.total,
      alreadyAwarded: {
        complete: p.run ? await hasLedger(conn, p.userId, 'complete_bonus', 'run', p.run.id) : true,
        perfect: p.run ? await hasLedger(conn, p.userId, 'perfect_bonus', 'run', p.run.id) : true,
        // a season without templates has no set to complete
        set: setGiven || species.total === 0,
      },
    },
    p.s.gp_sources,
  );
  const out: BonusOut[] = [];
  for (const b of due) {
    const perSeason = b.reason === 'set_bonus';
    await addGp(conn, {
      userId: p.userId,
      delta: b.delta,
      reason: b.reason,
      refType: perSeason ? 'season' : 'run',
      refId: perSeason ? p.seasonId : p.run!.id,
      seasonId: p.seasonId,
      note: p.note,
    });
    out.push({ kind: b.reason, gp: b.delta });
  }
  if (species.total > 0 && species.have >= species.total) await grantSecretCards(conn, p.userId, p.seasonId, p.at, p.s);
  return out;
}

/** The secret "living fossil" card(s) of the season, for a player who holds every species (04 §3). */
async function grantSecretCards(conn: PoolConnection, userId: number, seasonId: number, at: Date, s: Settings) {
  const tpls = await q<TemplateRow>(
    conn,
    `SELECT t.* FROM card_templates t
      WHERE t.season_id = ? AND t.kind = 'secret'
        AND NOT EXISTS (SELECT 1 FROM user_cards uc WHERE uc.user_id = ? AND uc.template_id = t.id)`,
    [seasonId, userId],
  );
  for (const tpl of tpls) {
    await insertCard(conn, { userId, tpl, at, s, step: null, atk: null, tier: null, playId: null, runId: null });
  }
}

/** Bonus ledger rows written for a cause (see awardBonuses `note`). */
export async function bonusesFor(db: Db, userId: number, note: string): Promise<BonusOut[]> {
  const rows = await q<{ reason: BonusOut['kind']; delta: number }>(
    db,
    `SELECT reason, delta FROM gp_ledger
      WHERE user_id = ? AND note = ? AND reason IN ('complete_bonus','perfect_bonus','set_bonus') ORDER BY id`,
    [userId, note],
  );
  return rows.map((r) => ({ kind: r.reason, gp: Number(r.delta) }));
}

// ── quiz (one question per card template, answered once per player; 04 §5) ─────────────────────────────

/** The template's quiz in a language (with its answer: server side only), or null when it has none. */
export function quizOf(tpl: Pick<TemplateRow, 'quiz'>, lang: Lang, s: Pick<Settings, 'languages'>): QuizItem | null {
  const item = quizFor(tpl.quiz, lang, s)?.[0];
  if (!item || !item.choices.length || item.answer < 0 || item.answer >= item.choices.length) return null;
  return item;
}

export const quizAnswer = (db: Db, userId: number, templateId: number) =>
  one<{ choice: number; correct: number }>(db, 'SELECT choice, correct FROM quiz_answers WHERE user_id = ? AND template_id = ?', [
    userId,
    templateId,
  ]);

export async function quizState(db: Db, userId: number, tpl: TemplateRow, s: Settings): Promise<CardDetailResponse['quiz']> {
  const has = quizOf(tpl, 'th', s) != null;
  const a = await quizAnswer(db, userId, Number(tpl.id));
  return { available: has && !a, answered: !!a, correct: a ? !!Number(a.correct) : null };
}

// ── views ──────────────────────────────────────────────────────────────────────────────────────

/** The player's card by user_cards.id (404 CARD_NOT_FOUND when it is not theirs). */
export async function ownedCardById(db: Db, userId: number, cardId: number): Promise<CardRow> {
  const c = await one<CardRow>(db, `SELECT ${CARD_COLS} FROM user_cards WHERE id = ? AND user_id = ?`, [cardId, userId]);
  if (!c) throw notFound('CARD_NOT_FOUND');
  return c;
}

/** Station of a template in its season (template.station_id, else the season_stations row pointing at it). */
async function stationOf(db: Db, tpl: TemplateRow): Promise<number | null> {
  if (tpl.station_id != null) return Number(tpl.station_id);
  const r = await one<{ station_id: number }>(db, 'SELECT station_id FROM season_stations WHERE season_id = ? AND card_template_id = ? LIMIT 1', [
    tpl.season_id,
    tpl.id,
  ]);
  return r ? Number(r.station_id) : null;
}

interface ViewCtx {
  lang: Lang;
  s: Settings;
  nickname: string;
}

/** CardView of an owned card (or a shadow when `owned` is null); the secret card shows the owner's nickname (04 §3). */
function cardView(
  p: { template: TemplateRow; plant: PlantRow; season: SeasonNames | null; owned: UserCardRow | null },
  ctx: ViewCtx,
): CardView {
  const card = buildCard({ ...p, lang: ctx.lang }, ctx.s);
  if (p.owned && p.template.kind === 'secret') card.ownerName = ctx.nickname;
  return card;
}

type SeasonNames = { id: number; name_th: string; name_en: string | null; name_zh: string | null };

export async function cardDetail(db: Db, userId: number, cardId: number, ctx: ViewCtx): Promise<Omit<CardDetailResponse, 'share'>> {
  const c = await ownedCardById(db, userId, cardId);
  const tpl = await one<TemplateRow>(db, 'SELECT * FROM card_templates WHERE id = ?', [c.template_id]);
  const plant = tpl ? await one<PlantRow>(db, 'SELECT * FROM plants WHERE id = ?', [tpl.plant_id]) : null;
  if (!tpl || !plant) throw notFound('CARD_NOT_FOUND');
  const season = await one<SeasonNames>(db, 'SELECT id, name_th, name_en, name_zh FROM seasons WHERE id = ?', [tpl.season_id]);
  return {
    card: cardView({ template: tpl, plant, season, owned: c }, ctx),
    station_id: await stationOf(db, tpl),
    template_id: Number(tpl.id),
    quiz: await quizState(db, userId, tpl, ctx.s),
  };
}

/** Sort: station cards 1–10, then explorer, knowledge, heritage (signs), secret; card number within a kind. */
const KIND_ORDER: CardKind[] = ['hero', 'explorer', 'knowledge', 'heritage', 'secret'];

export async function collection(db: Db, userId: number, seasonId: number, ctx: ViewCtx): Promise<CollectionResponse> {
  const season = await one<SeasonNames>(db, 'SELECT id, name_th, name_en, name_zh FROM seasons WHERE id = ?', [seasonId]);
  if (!season) throw notFound('SEASON_NOT_FOUND');
  const tpls = await q<TemplateRow & { st: number | null }>(
    db,
    `SELECT t.*, COALESCE(t.station_id, ss.station_id) AS st
       FROM card_templates t
       LEFT JOIN season_stations ss ON ss.season_id = t.season_id AND ss.card_template_id = t.id
      WHERE t.season_id = ?`,
    [seasonId],
  );
  const plantIds = [...new Set(tpls.map((t) => Number(t.plant_id)))];
  const plants = plantIds.length ? await q<PlantRow>(db, 'SELECT * FROM plants WHERE id IN (?)', [plantIds]) : [];
  const plantBy = new Map(plants.map((p) => [Number(p.id), p]));
  const owned = await q<CardRow>(db, `SELECT ${CARD_COLS} FROM user_cards WHERE user_id = ? AND season_id = ?`, [userId, seasonId]);
  const ownedBy = new Map(owned.map((c) => [Number(c.template_id), c]));

  const rows = tpls
    .filter((t) => plantBy.has(Number(t.plant_id)))
    .sort((a, b) => {
      const sa = a.st == null ? 99 : Number(a.st);
      const sb = b.st == null ? 99 : Number(b.st);
      if (sa !== sb) return sa - sb;
      const ka = KIND_ORDER.indexOf(a.kind);
      const kb = KIND_ORDER.indexOf(b.kind);
      if (ka !== kb) return ka - kb;
      return a.card_no.localeCompare(b.card_no);
    });
  const cards = rows.map((t) => {
    const o = ownedBy.get(Number(t.id)) ?? null;
    return {
      ...cardView({ template: t, plant: plantBy.get(Number(t.plant_id))!, season, owned: o }, ctx),
      owned: !!o,
      station_id: t.st == null ? null : Number(t.st),
      template_id: Number(t.id),
    };
  });
  return {
    season: { id: Number(season.id), name: i18n(season.name_th, season.name_en, season.name_zh) },
    cards,
    owned: cards.filter((c) => c.owned).length,
    total: cards.length,
  };
}

/** Showcase for the first page (signed out too): `n` random station (hero) cards of the season, those with art
 *  first, each shown at a random step 6–10 so the frames differ; nothing is owned, no back side. */
export async function showcase(db: Db, seasonId: number, n: number, lang: Lang, s: Settings, rnd: () => number = Math.random): Promise<CardView[]> {
  const season = await one<SeasonNames>(db, 'SELECT id, name_th, name_en, name_zh FROM seasons WHERE id = ?', [seasonId]);
  const tpls = await q<TemplateRow>(
    db,
    "SELECT * FROM card_templates WHERE season_id = ? AND kind = 'hero'",
    [seasonId],
  );
  const picked: TemplateRow[] = [];
  for (const pool of [tpls.filter((t) => t.art_url), tpls.filter((t) => !t.art_url)]) {
    while (picked.length < n && pool.length) picked.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  }
  if (!picked.length) return [];
  const plants = await q<PlantRow>(db, 'SELECT * FROM plants WHERE id IN (?)', [picked.map((t) => Number(t.plant_id))]);
  const plantBy = new Map(plants.map((p) => [Number(p.id), p]));
  return picked
    .filter((t) => plantBy.has(Number(t.plant_id)))
    .map((t) => {
      const step = 6 + Math.floor(rnd() * 5);
      const card = buildCard({ template: t, plant: plantBy.get(Number(t.plant_id))!, season, owned: null, lang }, s);
      return { ...card, tier: tierForStep(step, s.step_to_tier), atk: atkFor(step, 'medium', s.atk_table), step, back: undefined };
    });
}

/** Run score (04 §6): best ATK per station (hero) and per explorer spot in the run; heritage (no ATK) never counts. */
export async function computeRunScore(db: Db, runId: number, mode: Mode, s: Settings): Promise<number> {
  const rows = await q<{ station_id: number | null; spot_id: number | null; atk: number }>(
    db,
    `SELECT station_id, spot_id, MAX(atk) AS atk FROM plays
      WHERE run_id = ? AND atk IS NOT NULL AND review_status <> 'voided' GROUP BY station_id, spot_id`,
    [runId],
  );
  return runScore(
    rows.map((r) => ({ kind: (r.spot_id != null ? 'explorer' : 'hero') as CardKind, atk: Number(r.atk) })),
    mode,
    s.atk_table,
  );
}

// ── bonus quiz endpoints ─────────────────────────────────────────────────────────────────────────

/** GET /cards/:id/quiz: the question in the player's language, never the answer. */
export async function quizQuestion(db: Db, userId: number, cardId: number, lang: Lang, s: Settings): Promise<QuizQuestion> {
  const c = await ownedCardById(db, userId, cardId);
  const tpl = await templateById(db, Number(c.template_id));
  const quiz = tpl ? quizOf(tpl, lang, s) : null;
  if (!tpl || !quiz) throw notFound('QUIZ_NOT_FOUND');
  if (await quizAnswer(db, userId, Number(tpl.id))) throw conflict('QUIZ_ALREADY_ANSWERED', 'This quiz was already answered');
  return { template_id: Number(tpl.id), q: quiz.q, choices: quiz.choices, gp: s.gp_sources.quiz };
}

/**
 * POST /cards/:id/quiz {choice}: one answer per card (quiz_answers PK). Right → +gp_sources.quiz in the same
 * transaction (optional settings cap gp_sources.quiz_cap per season); wrong → 0 GP and no retry.
 */
export async function answerQuiz(userId: number, cardId: number, choice: number, s: Settings, at: Date): Promise<QuizAnswerResponse> {
  return tx(async (conn) => {
    const c = await one<CardRow>(conn, `SELECT ${CARD_COLS} FROM user_cards WHERE id = ? AND user_id = ? FOR UPDATE`, [cardId, userId]);
    if (!c) throw notFound('CARD_NOT_FOUND');
    const tpl = await templateById(conn, Number(c.template_id));
    const quiz = tpl ? quizOf(tpl, 'th', s) : null;
    if (!tpl || !quiz) throw notFound('QUIZ_NOT_FOUND');
    if (choice >= quiz.choices.length) throw bad('VALIDATION', 'choice is out of range', { field: 'choice' });
    if (await quizAnswer(conn, userId, Number(tpl.id))) throw conflict('QUIZ_ALREADY_ANSWERED', 'This quiz was already answered');
    const correct = choice === quiz.answer;
    try {
      await exec(conn, 'INSERT INTO quiz_answers (user_id, template_id, choice, correct, answered_at) VALUES (?, ?, ?, ?, ?)', [
        userId,
        tpl.id,
        choice,
        correct ? 1 : 0,
        at,
      ]);
    } catch (e: any) {
      if (e?.code === 'ER_DUP_ENTRY') throw conflict('QUIZ_ALREADY_ANSWERED', 'This quiz was already answered');
      throw e;
    }
    let gp = 0;
    if (correct) {
      const seasonId = Number(tpl.season_id);
      const already = await sumFor(conn, userId, 'quiz', 'AND season_id = ?', [seasonId]);
      gp = capped(s.gp_sources.quiz, already, s.gp_sources.quiz_cap);
      await addGp(conn, { userId, delta: gp, reason: 'quiz', refType: 'card', refId: Number(c.id), seasonId });
    }
    return { correct, answer: quiz.answer, gp_awarded: gp, gp_balance: await balance(conn, userId) };
  });
}
