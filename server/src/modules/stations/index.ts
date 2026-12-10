// GET /stations (public map data, cacheable) and GET /stations/:id/brief (Station + GameIntro, player session).
import { Router } from 'express';
import type { DifficultyParams, Lang, PlantContent, StationBrief, StationView } from '@bcq/shared';
import { LANGS } from '@bcq/shared';
import { getPool } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah, notFound } from '../../lib/errors';
import { idParam, parse, playerLang } from '../../lib/http';
import { now } from '../../lib/time';
import { settings } from '../../settings';
import { requireUsableRun } from '../runs/service';
import { sessionUser } from '../users/service';
import {
  buildCard,
  contentSeason,
  gameAssets,
  gameItems,
  ownedCard,
  perLangList,
  plantById,
  quizFor,
  seasonById,
  templateById,
  templateForPlant,
} from './content';
import { runProgress, stationClosed, stationRow, stationRows, toStationView } from './service';

export const stationsRouter = Router();

stationsRouter.get(
  '/stations',
  ah(async (_req, res) => {
    const db = getPool();
    const rows = await stationRows(db, await contentSeason(db, now()));
    const out: StationView[] = rows.map(toStationView);
    // short: admins open/close stations during the day
    res.set('Cache-Control', 'public, max-age=30');
    res.json(out);
  }),
);

stationsRouter.get(
  '/stations/:id/brief',
  requirePlayer,
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const db = getPool();
    const s = await settings();
    const at = now();
    const u = await sessionUser(db, req.player?.sub);
    const userId = Number(u.id);

    // season 0 = station columns only (no season joined yet)
    const exists = await stationRow(db, 0, id);
    if (!exists) throw notFound('STATION_NOT_FOUND');
    if (!Number(exists.active)) throw await stationClosed(db, id);
    const run = await requireUsableRun(db, userId, at);
    const seasonId = Number(run.season_id);
    const row = (await stationRow(db, seasonId, id))!;
    if (row.plant_id == null) throw notFound('STATION_NOT_FOUND', 'Station has no plant this season');

    const plant = await plantById(db, Number(row.plant_id));
    const tpl = row.template_id != null ? await templateById(db, Number(row.template_id)) : await templateForPlant(db, seasonId, Number(row.plant_id));
    if (!plant || !tpl) throw notFound('STATION_NOT_FOUND', 'Station card is missing');
    const [season, owned] = await Promise.all([seasonById(db, seasonId), ownedCard(db, userId, Number(tpl.id))]);
    const lang = playerLang(req, u.locale);
    const mode = run.play_mode;
    const station = toStationView(row);

    const facts = perLangList(tpl.station_facts, s);
    const content = (l: Lang) => buildCard({ template: tpl, plant, season, owned, lang: l }, s);
    // the quiz (with its answer) goes to the client only when the station's fallback game needs it
    const withQuiz = station.fallback_game === 'fb_quiz';
    // fb_quiz uses the season's bonus-question bank (05 row 73): this station's card first, then every other card's
    const bank: unknown[] = [];
    if (withQuiz) {
      const [rows] = await db.query<any[]>('SELECT id, quiz FROM card_templates WHERE season_id = ? AND quiz IS NOT NULL ORDER BY id', [seasonId]);
      bank.push(tpl.quiz, ...rows.filter((r) => Number(r.id) !== Number(tpl.id)).map((r) => r.quiz));
    }
    const quizBank = (l: Lang) => bank.flatMap((v) => quizFor(v, l, s) ?? []);
    const plantContent = {} as Record<Lang, PlantContent>;
    const factsOut = {} as Record<Lang, string[]>;
    for (const l of LANGS) {
      const c = content(l);
      factsOut[l] = facts?.[l]?.length ? facts[l] : c.fact ? [c.fact] : [];
      plantContent[l] = {
        plantId: Number(plant.id),
        name: c.cardName,
        scientific: plant.scientific,
        element: plant.element,
        art: tpl.art_url,
        facts: factsOut[l],
        gameAssets: gameAssets(tpl.game_assets),
        gameItems: gameItems(tpl.game_assets, l, s),
        quiz: withQuiz ? quizBank(l) : undefined,
      };
    }
    const diff = (game: string): DifficultyParams => s.difficulty?.[game]?.[mode] ?? {};
    const [progress] = await runProgress(db, run, s, at, id);

    const out: StationBrief = {
      station,
      card: content(lang),
      facts: factsOut,
      mascot: station.mascot,
      mascot_lines: perLangList(tpl.mascot_lines, s),
      mode,
      params: diff(row.game_type),
      fallback_params: diff(row.fallback_game),
      plant: plantContent,
      progress,
    };
    res.json(out);
  }),
);
