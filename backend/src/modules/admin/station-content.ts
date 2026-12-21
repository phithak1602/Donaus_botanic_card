import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import type {
  AdminStationContent,
  AdminStationContentSave,
  GameId,
  I18nText,
  Lang,
  MascotId,
  StationImageUploaded,
  StationIntro,
} from '@bcq/shared';
import {
  LANGS,
  MASCOT_IDS,
  STATION_CONTENT_LIMITS as LIMIT,
  STATION_FACTS,
  STATION_NUMBER,
  STATION_RULES,
  isStationPicture,
  maxAtkByMode,
  targetOfStation,
  textLength,
  withGameConfig,
} from '@bcq/shared';
import { config } from '../../config';
import { exec, getPool, one, tx, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { ah, bad, conflict, notFound } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { now } from '../../lib/time';
import { settings } from '../../settings';
import { sniff } from '../admin-cards/images';
import { guardSeason, linesOf, requireTemplate } from '../admin-cards/service';
import { writeChange } from '../admin-cards/templates';
import { liveConfig } from '../game-config/service';
import { loadSharp } from '../share/render';
import { buildCard, contentSeason, plantById, templateById, templateForPlant } from '../stations/content';
import { introOf } from '../stations/intro';
import { staffSession } from './staff';

export const adminStationContentRouter = Router();

const SUBDIR = 'stations';
const PICTURE_PX = 320;
const MODE = 'medium';

type Texts = Record<Lang, string>;

interface HouseRow {
  id: number;
  game_type: string;
  house_name_th: string;
  house_name_en: string | null;
  house_name_zh: string | null;
}

interface SeatRow {
  season_id: number;
  season_name: string;
  season_status: 'draft' | 'live' | 'ended';
  plant_id: number | null;
  host_mascot: MascotId | null;
  template_id: number | null;
}

const uploadsBase = () => `${config().UPLOAD_PUBLIC_URL.replace(/\/$/, '')}/${SUBDIR}/`;

const isPicture = (v: string) =>
  isStationPicture(v) ||
  (v.startsWith(uploadsBase()) && /^s\d+-[a-f0-9]{16}\.[a-z]+$/.test(v.slice(uploadsBase().length)));

async function requireHouse(db: Db, id: number, lock = false): Promise<HouseRow> {
  const row = await one<HouseRow>(
    db,
    `SELECT id, game_type, house_name_th, house_name_en, house_name_zh FROM stations WHERE id = ?${lock ? ' FOR UPDATE' : ''}`,
    [id],
  );
  if (!row) throw notFound('STATION_NOT_FOUND');
  return row;
}

async function seatOf(db: Db, stationId: number, at: Date): Promise<SeatRow> {
  const seasonId = await contentSeason(db, at);
  const row = await one<SeatRow>(
    db,
    `SELECT s.id AS season_id, s.name_th AS season_name, s.status AS season_status, ss.plant_id, ss.host_mascot,
            ss.card_template_id AS template_id
       FROM seasons s
       LEFT JOIN season_stations ss ON ss.season_id = s.id AND ss.station_id = ?
      WHERE s.id = ?`,
    [stationId, seasonId],
  );
  if (!row) throw conflict('NO_SEASON', 'No season is open');
  if (row.template_id == null && row.plant_id != null) {
    const t = await templateForPlant(db, seasonId, Number(row.plant_id));
    return { ...row, template_id: t ? Number(t.id) : null };
  }
  return row;
}

const houseOf = (r: HouseRow): Texts => ({
  th: r.house_name_th,
  en: r.house_name_en ?? '',
  zh: r.house_name_zh ?? '',
});

const mascotOf = (seat: SeatRow, templateMascot: string | null | undefined): MascotId =>
  seat.host_mascot ?? MASCOT_IDS.find((m) => m === templateMascot) ?? 'pruk';

async function contentOf(db: Db, id: number, at: Date): Promise<AdminStationContent> {
  const [house, seat, saved, s, live] = await Promise.all([
    requireHouse(db, id),
    seatOf(db, id, at),
    one<{ content: unknown; revision: number; updated_at: Date }>(
      db,
      'SELECT content, revision, updated_at FROM station_intro WHERE station_id = ?',
      [id],
    ),
    settings(),
    liveConfig(db, targetOfStation(id), at),
  ]);
  const template = seat.template_id == null ? null : await templateById(db, Number(seat.template_id));
  const plant = template ? await plantById(db, Number(template.plant_id)) : null;
  const cardFact = (lang: Lang) =>
    template && plant ? (buildCard({ template, plant, season: null, owned: null, lang }, s).fact ?? '') : '';
  const game: GameId = live.config.game;
  return {
    station_id: id,
    revision: Number(saved?.revision ?? 0),
    updated_at: saved ? new Date(saved.updated_at).toISOString() : null,
    game,
    intro: saved ? introOf(saved.content) : null,
    house_name: houseOf(house),
    mascot: mascotOf(seat, template?.host_mascot),
    facts: linesOf(template?.station_facts, STATION_FACTS),
    season: {
      id: Number(seat.season_id),
      name_th: seat.season_name,
      editable: seat.season_status !== 'ended',
      has_card: template != null,
    },
    preview: {
      mode: MODE,
      params: withGameConfig(s, live.config).difficulty?.[game]?.[MODE] ?? {},
      max_atk: maxAtkByMode(s.atk_table)[MODE],
      plays_per_day: s.replays_per_day,
      card_fact: { th: cardFact('th'), en: cardFact('en'), zh: cardFact('zh') },
      fallback_lang: s.languages?.fallback ?? 'en',
    },
  };
}

adminStationContentRouter.get(
  '/admin/stations/:id/content',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const db = getPool();
    await requireHouse(db, id);
    res.json(await contentOf(db, id, now()));
  }),
);

const line = z
  .string()
  .max(500)
  .transform((s) => s.replace(/\s+/g, ' ').trim());
const plainLine = line.refine((s) => !s.includes('{{'), { message: 'no placeholders here' });
const ruleLine = line.refine((s) => !s.replace(STATION_NUMBER, '').includes('{{'), {
  message: 'one number placeholder at most',
});
const some = <T extends z.ZodTypeAny>(t: T) =>
  z.object({ th: t.optional(), en: t.optional(), zh: t.optional() }).strict();
const every = <T extends z.ZodTypeAny>(t: T) => z.object({ th: t, en: t, zh: t }).strict();

const introBody = z
  .object({
    title: some(plainLine),
    tip: some(plainLine),
    rules: z
      .array(z.object({ img: z.string().min(1).max(255), no: z.boolean(), text: some(ruleLine) }).strict())
      .length(STATION_RULES),
  })
  .strict();

const saveBody = z
  .object({
    revision: z.number().int().min(0),
    intro: introBody.nullable().optional(),
    house_name: every(plainLine).optional(),
    mascot: z.enum(MASCOT_IDS).optional(),
    facts: every(z.array(plainLine).max(STATION_FACTS)).optional(),
  })
  .strict()
  .refine((b) => b.intro !== undefined || b.house_name || b.mascot || b.facts, { message: 'nothing to change' });

const filled = (t: I18nText): I18nText => {
  const out: I18nText = {};
  for (const l of LANGS) if (t[l]) out[l] = t[l];
  return out;
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function fits(field: keyof typeof LIMIT, lang: Lang, text: string | undefined, before: string | undefined) {
  if (!text || text === before) return;
  if (textLength(text.replace(STATION_NUMBER, '0')) > LIMIT[field])
    throw bad('TEXT_TOO_LONG', `${field} is longer than ${LIMIT[field]}`, { field, lang, max: LIMIT[field] });
}

function checkedIntro(next: NonNullable<AdminStationContentSave['intro']>, before: StationIntro | null): StationIntro {
  for (const l of LANGS) {
    fits('title', l, next.title[l], before?.title[l]);
    fits('tip', l, next.tip[l], before?.tip[l]);
    next.rules.forEach((r, i) => fits('rule', l, r.text[l], before?.rules[i]?.text[l]));
  }
  next.rules.forEach((r, i) => {
    if (!isPicture(r.img)) throw bad('IMAGE_URL', 'Upload the picture first (POST …/content/images)', { rule: i + 1 });
  });
  return {
    title: filled(next.title),
    tip: filled(next.tip),
    rules: next.rules.map((r) => ({ img: r.img, no: r.no, text: filled(r.text) })),
  };
}

async function saveFacts(conn: Db, staffId: number, templateId: number, facts: Record<Lang, string[]>) {
  const t = await requireTemplate(conn, templateId, true);
  const before = linesOf(t.station_facts, STATION_FACTS);
  const after = linesOf(Object.fromEntries(LANGS.map((l) => [l, facts[l].filter(Boolean)])), STATION_FACTS);
  if (same(before, after)) return null;
  for (const l of LANGS)
    for (const f of after[l])
      fits(
        'fact',
        l,
        f,
        before[l].find((x) => x === f),
      );
  const stored = Object.fromEntries(LANGS.map((l) => [l, after[l].filter(Boolean)]).filter(([, v]) => v.length));
  await writeChange(
    conn,
    staffId,
    t,
    {
      sets: { station_facts: Object.keys(stored).length ? JSON.stringify(stored) : null },
      plantSets: {},
      before: { station_facts: before },
      after: { station_facts: after },
      content: true,
      langs: new Set(LANGS.filter((l) => !same(before[l], after[l]))),
    },
    'card_update',
  );
  return { before, after };
}

adminStationContentRouter.put(
  '/admin/stations/:id/content',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const body = parse(saveBody, req.body);
    const at = now();
    await tx(async (conn) => {
      const house = await requireHouse(conn, id, true);
      const saved = await one<{ content: unknown; revision: number }>(
        conn,
        'SELECT content, revision FROM station_intro WHERE station_id = ? FOR UPDATE',
        [id],
      );
      const revision = Number(saved?.revision ?? 0);
      if (revision !== body.revision)
        throw conflict('CONTENT_CHANGED', 'The station content was changed by someone else', { revision });

      const was: Record<string, unknown> = {};
      const is: Record<string, unknown> = {};
      const introBefore = saved ? introOf(saved.content) : null;
      let intro = introBefore;
      if (body.intro !== undefined) {
        intro = body.intro === null ? null : checkedIntro(body.intro, introBefore);
        if (!same(intro, introBefore)) {
          was.intro = introBefore;
          is.intro = intro;
        }
      }
      if (body.house_name) {
        const before = houseOf(house);
        const after = body.house_name;
        if (!after.th) throw bad('HOUSE_NAME_REQUIRED', 'The Thai house name is needed');
        for (const l of LANGS) fits('house', l, after[l], before[l]);
        if (!same(before, { th: after.th, en: after.en, zh: after.zh })) {
          was.house_name = before;
          is.house_name = after;
          await exec(conn, 'UPDATE stations SET house_name_th = ?, house_name_en = ?, house_name_zh = ? WHERE id = ?', [
            after.th,
            after.en || null,
            after.zh || null,
            id,
          ]);
        }
      }
      if (body.mascot || body.facts) {
        const seat = await seatOf(conn, id, at);
        guardSeason(seat.season_status, 'content');
        if (seat.plant_id == null) throw conflict('NO_STATION_CARD', 'The station has no plant this season');
        if (body.mascot && body.mascot !== seat.host_mascot) {
          was.mascot = seat.host_mascot;
          is.mascot = body.mascot;
          await exec(conn, 'UPDATE season_stations SET host_mascot = ? WHERE season_id = ? AND station_id = ?', [
            body.mascot,
            seat.season_id,
            id,
          ]);
          if (seat.template_id != null)
            await exec(conn, 'UPDATE card_templates SET host_mascot = ? WHERE id = ?', [body.mascot, seat.template_id]);
        }
        if (body.facts) {
          if (seat.template_id == null) throw conflict('NO_STATION_CARD', 'The station has no card this season');
          const changed = await saveFacts(conn, req.staff!.sub, Number(seat.template_id), body.facts);
          if (changed) {
            was.facts = changed.before;
            is.facts = changed.after;
          }
        }
      }
      if (!Object.keys(is).length) return;
      await exec(
        conn,
        `INSERT INTO station_intro (station_id, content, revision, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE content = VALUES(content), revision = VALUES(revision),
                                 updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)`,
        [id, JSON.stringify(intro ?? {}), revision + 1, req.staff!.sub, at],
      );
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'station_content',
        target: `station:${id}`,
        payload: { before: was, after: is, revision: revision + 1 },
      });
    });
    res.json(await contentOf(getPool(), id, at));
  }),
);

let single: RequestHandler | null = null;
const upload: RequestHandler = (req, res, next) => {
  single ??= multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: Math.round(config().UPLOAD_MAX_MB * 1024 * 1024), files: 1, fields: 0 },
  }).single('image');
  single(req, res, (err?: unknown) => {
    if (!(err instanceof multer.MulterError) || err.code === 'LIMIT_FILE_SIZE') return next(err);
    next(bad('IMAGE_INVALID', err.message));
  });
};

adminStationContentRouter.post(
  '/admin/stations/:id/content/images',
  ...staffSession(),
  upload,
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    await requireHouse(getPool(), id);
    const file = req.file;
    if (!file?.buffer?.length) throw bad('IMAGE_INVALID', 'Send the picture as multipart field "image"');
    const type = sniff(file.buffer);
    if (!type) throw bad('IMAGE_INVALID', 'JPEG, PNG or WebP only');
    let data: Buffer = file.buffer;
    let ext: string = type;
    const sharp = await loadSharp();
    if (sharp) {
      try {
        data = await sharp(file.buffer)
          .rotate()
          .resize(PICTURE_PX, PICTURE_PX, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 84, alphaQuality: 100 })
          .toBuffer();
        ext = 'webp';
      } catch {
        throw bad('IMAGE_INVALID', 'The picture could not be read');
      }
    }
    const dir = join(resolve(config().UPLOAD_DIR), SUBDIR);
    await mkdir(dir, { recursive: true });
    const name = `s${id}-${randomBytes(8).toString('hex')}.${ext}`;
    await writeFile(join(dir, name), data);
    const out: StationImageUploaded = { url: `${uploadsBase()}${name}` };
    await audit(getPool(), {
      actorType: 'staff',
      actorId: req.staff!.sub,
      action: 'station_image',
      target: `station:${id}`,
      payload: { url: out.url, bytes: data.length },
    });
    res.status(201).json(out);
  }),
);
