// Card templates of a season: list with filters, the editor (3 languages, facts, quiz, mascot lines, game pictures
// and items) and translation checks. A card is saved however unfinished it is; cardMissing (shared) says what it lacks.
// JSON written here is what stations/content.ts reads: content {lang:{front_fact,…}}, station_facts {lang:[3]},
// quiz {th:{q,choices},en,zh,answer}, mascot_lines {lang:[…]}, game_assets {slot:url, items:[{id,label,image,category}]}.
import { Router } from 'express';
import { z } from 'zod';
import type { AdminCardSummary, AdminGameItem, AdminQuiz, Lang, TranslatedLang } from '@bcq/shared';
import {
  CONTENT_FIELDS,
  FRONT_FACT_MAX,
  GAME_ITEMS_MAX,
  LANGS,
  missingByLang,
  MASCOT_IDS,
  QUIZ_CHOICES_MAX,
  QUIZ_CHOICES_MIN,
  STATION_FACTS,
  textLength,
} from '@bcq/shared';
import { config } from '../../config';
import { exec, getPool, json, q, tx, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { ah, bad, conflict } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { now } from '../../lib/time';
import { staffSession } from '../admin/staff';
import { plantFields } from './seasons';
import {
  TEMPLATE_SQL,
  allowedGames,
  assetsOf,
  categoriesOf,
  contentOf,
  guardSeason,
  linesOf,
  missingOf,
  newestSeasonId,
  quizOf,
  requireTemplate,
  slotsOf,
  storedTranslation,
  toSummary,
  toTemplate,
  translationOf,
  withStationFallback,
  type TemplateDbRow,
} from './service';

export const adminTemplatesRouter = Router();

// ── list ──────────────────────────────────────────────────────────────────────────────────────────────────

const listQuery = z.object({
  season: z.coerce.number().int().positive().optional(),
  kind: z.enum(['hero', 'explorer', 'knowledge', 'heritage', 'secret']).optional(),
  translation: z.enum(['pending', 'done', 'checked']).optional(),
  station: z.coerce.number().int().min(0).optional(),
});

/** translation filter: pending = a language has empty fields; checked = both reviewed; done = the rest */
function translationBucket(s: AdminCardSummary): 'pending' | 'done' | 'checked' {
  const v = Object.values(s.translation);
  if (v.includes('pending')) return 'pending';
  return v.every((x) => x === 'checked') ? 'checked' : 'done';
}

adminTemplatesRouter.get(
  '/admin/card-templates',
  ...staffSession(),
  ah(async (req, res) => {
    const f = parse(listQuery, req.query);
    const db = getPool();
    const season = f.season ?? (await newestSeasonId(db));
    if (season == null) return res.json([]);
    const rows = await withStationFallback(
      db,
      await q<TemplateDbRow>(
        db,
        `${TEMPLATE_SQL} WHERE t.season_id = ? ORDER BY t.station_id IS NULL, t.station_id, FIELD(t.kind, 'hero', 'heritage', 'explorer', 'knowledge', 'secret'), t.card_no, t.id`,
        [season],
      ),
    );
    const out = rows
      .filter((r) => (f.kind ? r.kind === f.kind : true))
      .filter((r) =>
        f.station == null ? true : f.station === 0 ? r.station_id == null : Number(r.station_id) === f.station,
      )
      .map(toSummary)
      .filter((s) => (f.translation ? translationBucket(s) === f.translation : true));
    res.json(out);
  }),
);

adminTemplatesRouter.get(
  '/admin/card-templates/:id',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const db = getPool();
    res.json(await toTemplate(db, await requireTemplate(db, id)));
  }),
);

// ── patch ─────────────────────────────────────────────────────────────────────────────────────────────────

const text = (n: number) =>
  z
    .string()
    .max(n)
    .transform((s) => s.trim());
const perLang = <T extends z.ZodTypeAny>(t: T) =>
  z.object({ th: t.optional(), en: t.optional(), zh: t.optional() }).strict();
const quizLang = z.object({ q: text(300), choices: z.array(text(120)).max(QUIZ_CHOICES_MAX) }).strict();
const quizBody = z
  .object({
    th: quizLang,
    en: quizLang,
    zh: quizLang,
    answer: z
      .number()
      .int()
      .min(0)
      .max(QUIZ_CHOICES_MAX - 1),
  })
  .strict();
const itemBody = z
  .object({
    id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
    label: z
      .object({ th: text(60), en: text(60).optional().default(''), zh: text(60).optional().default('') })
      .strict(),
    image: z.string().max(255).nullable(),
    category: z.string().min(1).max(40),
  })
  .strict();

const patchBody = z
  .object({
    plant: z.object(plantFields).partial().strict().optional(),
    card_no: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9./-]{1,10}$/)
      .optional(),
    content: perLang(
      z
        .object({ front_fact: text(1000), traits: text(1000), significance: text(1000), did_you_know: text(1000) })
        .partial()
        .strict(),
    ).optional(),
    station_facts: perLang(z.array(text(200)).max(STATION_FACTS)).optional(),
    quiz: quizBody.nullable().optional(),
    host_mascot: z.enum(MASCOT_IDS).nullable().optional(),
    mascot_lines: perLang(z.array(text(300)).max(10)).optional(),
    game_assets: z
      .object({
        slots: z.record(z.string().max(40), z.string().max(2000).nullable()).optional(),
        items: z.array(itemBody).max(GAME_ITEMS_MAX).optional(),
      })
      .strict()
      .optional(),
    translation_reviewer: z.string().trim().max(100).nullable().optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, { message: 'nothing to change' });

type PatchBody = z.infer<typeof patchBody>;

/** Uploaded picture of ours (this module's folder) or a bundled image; nothing else is stored as a picture. */
export function isOurImage(url: string): boolean {
  const base = config().UPLOAD_PUBLIC_URL.replace(/\/$/, '');
  return (url.startsWith(`${base}/cards/`) && !url.includes('..')) || /^\/assets\/images\/[A-Za-z0-9_./-]+$/.test(url);
}

/** spotdiff_spots: JSON [{x, y}] fractions 0–1 (1–12 points), stored as a string slot. */
function pointsJson(v: string): string {
  let list: unknown;
  try {
    list = JSON.parse(v);
  } catch {
    throw bad('POINTS_INVALID', 'spotdiff_spots must be JSON [{x, y}]');
  }
  const ok =
    Array.isArray(list) &&
    list.length >= 1 &&
    list.length <= 12 &&
    list.every((p) => p && typeof p === 'object' && [p.x, p.y].every((n) => typeof n === 'number' && n >= 0 && n <= 1));
  if (!ok) throw bad('POINTS_INVALID', 'spotdiff_spots: 1–12 points {x, y} between 0 and 1');
  return JSON.stringify(
    (list as { x: number; y: number }[]).map((p) => ({
      x: Math.round(p.x * 1000) / 1000,
      y: Math.round(p.y * 1000) / 1000,
    })),
  );
}

/** Validated quiz → stored JSON (languages without a question left out, so players fall back). */
function quizJson(qz: AdminQuiz): Record<string, unknown> {
  const th = { q: qz.th.q, choices: qz.th.choices };
  if (!th.q || th.choices.length < QUIZ_CHOICES_MIN || th.choices.some((c) => !c))
    throw bad('QUIZ_INCOMPLETE', 'Thai question and every choice are needed', { lang: 'th' });
  if (qz.answer >= th.choices.length) throw bad('QUIZ_ANSWER', 'answer is not one of the choices');
  const out: Record<string, unknown> = { th, answer: qz.answer };
  for (const l of ['en', 'zh'] as const) {
    const x = qz[l];
    const empty = !x.q && x.choices.every((c) => !c);
    if (empty) continue;
    if (!x.q || x.choices.length !== th.choices.length || x.choices.some((c) => !c))
      throw bad('QUIZ_INCOMPLETE', `The ${l} question needs the question and every choice (or leave it all empty)`, {
        lang: l,
      });
    out[l] = { q: x.q, choices: x.choices };
  }
  return out;
}

/** {lang: value} without empty languages; null when nothing is left. */
function compact<T>(o: Record<Lang, T>, empty: (v: T) => boolean): Record<string, T> | null {
  const out: Record<string, T> = {};
  for (const l of LANGS) if (!empty(o[l])) out[l] = o[l];
  return Object.keys(out).length ? out : null;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

interface Applied {
  sets: Record<string, unknown>;
  plantSets: Record<string, unknown>;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  content: boolean;
  /** languages whose text changed ('checked' translation flag drops) */
  langs: Set<Lang>;
}

async function applyPatch(conn: Db, t: TemplateDbRow, b: PatchBody): Promise<Applied> {
  const a: Applied = { sets: {}, plantSets: {}, before: {}, after: {}, content: false, langs: new Set() };
  const change = (key: string, before: unknown, after: unknown, store: unknown, col = key, langs: Lang[] = []) => {
    if (same(before, after)) return;
    a.before[key] = before;
    a.after[key] = after;
    a.sets[col] = store;
    a.content = true;
    for (const l of langs) a.langs.add(l);
  };

  if (b.plant) {
    const plant = (await q<any>(conn, 'SELECT * FROM plants WHERE id = ? FOR UPDATE', [t.plant_id]))[0];
    for (const [k, v] of Object.entries(b.plant)) {
      if (v === undefined || same(plant[k], v)) continue;
      a.before[`plant.${k}`] = plant[k];
      a.after[`plant.${k}`] = v;
      a.plantSets[k] = v;
      a.content = true;
      const m = /_(th|en|zh)$/.exec(k);
      if (m) a.langs.add(m[1] as Lang);
      else LANGS.forEach((l) => a.langs.add(l));
    }
  }
  if (b.card_no !== undefined && b.card_no !== t.card_no) {
    guardSeason(t.season_status, 'structure');
    change('card_no', t.card_no, b.card_no, b.card_no);
  }
  if (b.content) {
    const cur = contentOf(t.content);
    const next = structuredClone(cur);
    const touched: Lang[] = [];
    for (const l of LANGS) {
      const p = b.content[l];
      if (!p) continue;
      for (const f of CONTENT_FIELDS) {
        const v = p[f];
        if (v === undefined || v === cur[l][f]) continue;
        if (f === 'front_fact' && textLength(v) > FRONT_FACT_MAX)
          throw bad('FRONT_FACT_TOO_LONG', `front_fact (${l}) is longer than ${FRONT_FACT_MAX} characters`, {
            lang: l,
            length: textLength(v),
          });
        next[l][f] = v;
        touched.push(l);
      }
    }
    const store = (c: typeof next) => {
      const o: Record<string, Record<string, string>> = {};
      for (const l of LANGS) {
        const fields = Object.fromEntries(CONTENT_FIELDS.filter((f) => c[l][f]).map((f) => [f, c[l][f]]));
        if (Object.keys(fields).length) o[l] = fields;
      }
      return Object.keys(o).length ? JSON.stringify(o) : null;
    };
    change('content', cur, next, store(next), 'content', touched);
  }
  if (b.station_facts) {
    const cur = linesOf(t.station_facts, STATION_FACTS);
    const next = structuredClone(cur);
    const touched: Lang[] = [];
    for (const l of LANGS) {
      const v = b.station_facts[l];
      if (!v) continue;
      next[l] = Array.from({ length: STATION_FACTS }, (_, i) => v[i] ?? '');
      if (!same(next[l], cur[l])) touched.push(l);
    }
    // stored compact: empty lines dropped (perLangList skips them anyway)
    const stored = compact(
      Object.fromEntries(LANGS.map((l) => [l, next[l].filter(Boolean)])) as Record<Lang, string[]>,
      (x) => !x.length,
    );
    change('station_facts', cur, next, stored ? JSON.stringify(stored) : null, 'station_facts', touched);
  }
  if (b.quiz !== undefined) {
    const cur = quizOf(t.quiz);
    const stored = b.quiz ? quizJson(b.quiz) : null;
    const next = stored ? quizOf(stored) : null;
    const touched = LANGS.filter((l) => !same(cur?.[l], next?.[l]) || cur?.answer !== next?.answer);
    change('quiz', cur, next, stored ? JSON.stringify(stored) : null, 'quiz', touched);
  }
  if (b.host_mascot !== undefined) change('host_mascot', t.host_mascot, b.host_mascot, b.host_mascot);
  if (b.mascot_lines) {
    const cur = linesOf(t.mascot_lines, null);
    const next = structuredClone(cur);
    const touched: Lang[] = [];
    for (const l of LANGS) {
      const v = b.mascot_lines[l];
      if (!v) continue;
      next[l] = v.filter(Boolean);
      if (!same(next[l], cur[l])) touched.push(l);
    }
    const stored = compact(next, (x) => !x.length);
    change('mascot_lines', cur, next, stored ? JSON.stringify(stored) : null, 'mascot_lines', touched);
  }
  if (b.game_assets) {
    const games = allowedGames(t);
    const { image, points } = slotsOf(games);
    const cats = categoriesOf(games);
    const allCats = new Set(Object.values(cats).flat());
    const cur = assetsOf(t.game_assets);
    const raw = json<any>(t.game_assets, null);
    const next: Record<string, unknown> = raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : {};
    for (const [slot, v] of Object.entries(b.game_assets.slots ?? {})) {
      if (!image.has(slot) && !points.has(slot))
        throw bad('SLOT_NOT_USED', `No game of this card reads "${slot}"`, { slot, allowed: [...image, ...points] });
      if (v == null || v === '') delete next[slot];
      else if (points.has(slot)) next[slot] = pointsJson(v);
      else if (!isOurImage(v)) throw bad('IMAGE_URL', 'Upload the picture first (POST …/images)', { slot });
      else next[slot] = v;
    }
    if (b.game_assets.items) {
      if (b.game_assets.items.length && !allCats.size) throw bad('ITEMS_NOT_USED', 'No game of this card uses items');
      const ids = new Set<string>();
      const items: Record<string, unknown>[] = [];
      for (const it of b.game_assets.items as AdminGameItem[]) {
        if (ids.has(it.id)) throw bad('ITEM_DUPLICATE', `item id "${it.id}" twice`, { id: it.id });
        ids.add(it.id);
        if (!allCats.has(it.category))
          throw bad('CATEGORY_NOT_USED', `category "${it.category}" is not one of the games' categories`, {
            id: it.id,
            allowed: cats,
          });
        if (!it.label.th) throw bad('ITEM_LABEL', 'Every item needs a Thai label', { id: it.id });
        if (it.image && !isOurImage(it.image))
          throw bad('IMAGE_URL', 'Upload the picture first (POST …/images?slot=item)', { id: it.id });
        const label: Record<string, string> = { th: it.label.th };
        if (it.label.en) label.en = it.label.en;
        if (it.label.zh) label.zh = it.label.zh;
        items.push({ id: it.id, label, ...(it.image ? { image: it.image } : {}), category: it.category });
      }
      if (items.length) next.items = items;
      else delete next.items;
    }
    const after = assetsOf(next);
    const itemLangs = LANGS.filter(
      (l) =>
        !same(
          cur.items.map((i) => i.label[l]),
          after.items.map((i) => i.label[l]),
        ),
    );
    change('game_assets', cur, after, Object.keys(next).length ? JSON.stringify(next) : null, 'game_assets', itemLangs);
  }
  const reviewer = b.translation_reviewer === '' ? null : b.translation_reviewer;
  if (reviewer !== undefined && reviewer !== t.translation_reviewer) {
    a.before.translation_reviewer = t.translation_reviewer;
    a.after.translation_reviewer = reviewer;
    a.sets.translation_reviewer = reviewer;
  }
  return a;
}

/** translation_status after a change: languages whose text changed lose 'checked'; filled → done, else pending. */
async function refreshTranslation(conn: Db, id: number, langs: Set<Lang>) {
  const t = await requireTemplate(conn, id);
  const stored = storedTranslation(t.translation_status);
  const missing = missingByLang(missingOf(t));
  const out: Record<TranslatedLang, string> = { en: 'pending', zh: 'pending' };
  for (const l of ['en', 'zh'] as const)
    out[l] = missing[l] > 0 ? 'pending' : stored[l] === 'checked' && !langs.has(l) ? 'checked' : 'done';
  if (!same(stored, out))
    await exec(conn, 'UPDATE card_templates SET translation_status = ? WHERE id = ?', [JSON.stringify(out), id]);
}

/** Shared by PATCH and the picture upload: write `sets`, refresh the translation state, audit. */
export async function writeChange(
  conn: Db,
  staffId: number,
  t: TemplateDbRow,
  a: Pick<Applied, 'sets' | 'plantSets' | 'before' | 'after' | 'content' | 'langs'>,
  action: string,
) {
  if (Object.keys(a.plantSets).length) {
    const cols = Object.keys(a.plantSets);
    await exec(conn, `UPDATE plants SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [
      ...cols.map((c) => a.plantSets[c]),
      t.plant_id,
    ]);
  }
  const cols = Object.keys(a.sets);
  const parts = cols.map((c) => `${c} = ?`);
  if (parts.length)
    await exec(conn, `UPDATE card_templates SET ${parts.join(', ')}, updated_at = ? WHERE id = ?`, [
      ...cols.map((c) => a.sets[c]),
      now(),
      t.id,
    ]);
  if (a.content) await refreshTranslation(conn, Number(t.id), a.langs);
  await audit(conn, {
    actorType: 'staff',
    actorId: staffId,
    action,
    target: `card_template:${t.id}`,
    payload: { before: a.before, after: a.after },
  });
}

adminTemplatesRouter.patch(
  '/admin/card-templates/:id',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const b = parse(patchBody, req.body);
    await tx(async (conn) => {
      const t = await requireTemplate(conn, id, true);
      guardSeason(t.season_status, 'content');
      const a = await applyPatch(conn, t, b);
      if (!Object.keys(a.before).length) return;
      await writeChange(conn, req.staff!.sub, t, a, 'card_update');
    });
    const db = getPool();
    res.json(await toTemplate(db, await requireTemplate(db, id)));
  }),
);

// ── translation check ─────────────────────────────────────────────────────────────────────────────────────

async function respond(res: import('express').Response, id: number) {
  const db = getPool();
  res.json(await toTemplate(db, await requireTemplate(db, id)));
}

const translationBody = z
  .object({
    lang: z.enum(['en', 'zh']),
    checked: z.boolean(),
    reviewer: z.string().trim().max(100).nullable().optional(),
  })
  .strict();

adminTemplatesRouter.post(
  '/admin/card-templates/:id/translation',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const b = parse(translationBody, req.body);
    await tx(async (conn) => {
      const t = await requireTemplate(conn, id, true);
      guardSeason(t.season_status, 'content');
      const missing = missingByLang(missingOf(t));
      if (b.checked && missing[b.lang] > 0)
        throw conflict('TRANSLATION_INCOMPLETE', `The ${b.lang} text is not complete`, { missing: missing[b.lang] });
      const before = translationOf(t, missing);
      const after = { ...before, [b.lang]: b.checked ? 'checked' : missing[b.lang] > 0 ? 'pending' : 'done' };
      const reviewer = b.reviewer === undefined ? t.translation_reviewer : b.reviewer || null;
      if (b.checked && !reviewer) throw bad('REVIEWER_REQUIRED', 'Name the translation reviewer');
      await exec(
        conn,
        'UPDATE card_templates SET translation_status = ?, translation_reviewer = ?, updated_at = ? WHERE id = ?',
        [JSON.stringify(after), reviewer, now(), id],
      );
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'card_translation',
        target: `card_template:${id}`,
        payload: { lang: b.lang, before: before[b.lang], after: after[b.lang], reviewer },
      });
    });
    await respond(res, id);
  }),
);
