// GET /stations (public map data, cacheable) and GET /stations/:id/brief (Station + GameIntro, player session).
import { Router } from 'express';
import type { DifficultyParams, Lang, PlantContent, StationBrief, StationView } from '@bcq/shared';
import { LANGS, targetOfStation, withGameConfig } from '@bcq/shared';
import { getPool, one } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah, notFound } from '../../lib/errors';
import { idParam, parse, playerLang } from '../../lib/http';
import { now } from '../../lib/time';
import { settings } from '../../settings';
import { liveConfig, pinnedVersion } from '../game-config/service';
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
import { stationIntro } from './intro';
import {
  runProgress,
  stationClosed,
  stationFallback,
  stationRow,
  stationRows,
  toStationView,
  withLiveFallback,
} from './service';

export const stationsRouter = Router();

stationsRouter.get(
  '/stations',
  ah(async (_req, res) => {
    const db = getPool();
    const at = now();
    const rows = await withLiveFallback(db, await stationRows(db, await contentSeason(db, at)), at);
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
    const tpl =
      row.template_id != null
        ? await templateById(db, Number(row.template_id))
        : await templateForPlant(db, seasonId, Number(row.plant_id));
    if (!plant || !tpl) throw notFound('STATION_NOT_FOUND', 'Station card is missing');
    const [season, owned, intro] = await Promise.all([
      seasonById(db, seasonId),
      ownedCard(db, userId, Number(tpl.id)),
      stationIntro(db, id),
    ]);
    const lang = playerLang(req, u.locale);
    const mode = run.play_mode;
    const target = targetOfStation(id);
    const pin = await one<{ config_version_id: number | null; created_at: Date }>(
      db,
      `SELECT config_version_id, created_at FROM checkins
        WHERE user_id = ? AND run_id = ? AND station_id = ? AND expires_at > ? ORDER BY id DESC LIMIT 1`,
      [userId, run.id, id, at],
    );
    const version = pin
      ? await pinnedVersion(
          db,
          target,
          pin.config_version_id == null ? null : Number(pin.config_version_id),
          new Date(pin.created_at),
        )
      : await liveConfig(db, target, at);
    const station = {
      ...toStationView({ ...row, fallback_game: stationFallback(id, version.config) }),
      game: version.config.game,
    };

    const facts = perLangList(tpl.station_facts, s);
    const content = (l: Lang) => buildCard({ template: tpl, plant, season, owned, lang: l }, s);
    // the quiz (with its answer) goes to the client only when the station's fallback game needs it
    const withQuiz = station.fallback_game === 'fb_quiz';
    // fb_quiz uses the season's bonus-question bank (05 row 73): this station's card first, then every other card's
    const bank: unknown[] = [];
    if (withQuiz) {
      const [rows] = await db.query<any[]>(
        'SELECT id, quiz FROM card_templates WHERE season_id = ? AND quiz IS NOT NULL ORDER BY id',
        [seasonId],
      );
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
    const versioned = withGameConfig(s, version.config);
    const diff = (game: string): DifficultyParams => versioned.difficulty?.[game]?.[mode] ?? {};
    const [progress] = await runProgress(db, run, s, at, id);

    const out: StationBrief = {
      station,
      card: content(lang),
      facts: factsOut,
      mascot: station.mascot,
      mascot_lines: perLangList(tpl.mascot_lines, s),
      mode,
      params: diff(version.config.game),
      fallback_params: diff(station.fallback_game),
      config_version: version.version_no,
      plant: plantContent,
      progress,
      intro,
    };
    res.json(out);
  }),
);
