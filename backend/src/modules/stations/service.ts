// Stations of a season (map, admin), the closed-station suggestion, and per-run station progress (03 §3).
import type {
  FALLBACK_GAMES,
  GameConfig,
  GameId,
  MascotId,
  RunStationProgress,
  Settings,
  StationState,
  StationView,
} from '@bcq/shared';
import { playsLeft, targetOfStation } from '@bcq/shared';
import { json, one, q, type Db } from '../../db';
import { conflict } from '../../lib/errors';
import { today } from '../../lib/time';
import { liveConfig } from '../game-config/service';
import { i18n } from './content';
import { textsOf } from './intro';

export type FallbackGame = (typeof FALLBACK_GAMES)[number];

/**
 * Fallback games a station may use (05 "เกมสำรองที่ไม่ใช้กล้อง", column "แทนสถานี"): fb_quiz fits every station,
 * the others only the stations whose plant/theme they were drawn for. Game compatibility, not a business number.
 */
export const STATION_FALLBACKS: Record<number, readonly FallbackGame[]> = {
  1: ['fb_quiz'],
  2: ['fb_quiz', 'fb_spotdiff'],
  3: ['fb_quiz'],
  4: ['fb_quiz', 'fb_planthome'],
  5: ['fb_quiz', 'fb_planthome'],
  6: ['fb_quiz'],
  7: ['fb_quiz', 'fb_camwater'],
  8: ['fb_quiz', 'fb_rainforest'],
  9: ['fb_quiz', 'fb_spotdiff', 'fb_orchidmatch'],
  10: ['fb_quiz', 'fb_frog', 'fb_lotusload'],
};
export const fallbackOptions = (stationId: number): FallbackGame[] => [
  ...(STATION_FALLBACKS[stationId] ?? ['fb_quiz']),
];

export interface StationRow {
  id: number;
  house_name_th: string;
  house_name_en: string | null;
  house_name_zh: string | null;
  lat: number | null;
  lng: number | null;
  game_type: string;
  force_fallback: number;
  plant_change: 'staff' | 'needs_art' | 'fixed';
  active: number;
  closed_reason: string | null;
  updated_at: Date;
  plant_id: number | null;
  host_mascot: MascotId | null;
  plant_th: string | null;
  plant_en: string | null;
  plant_zh: string | null;
  scientific: string | null;
  art_url: string | null;
  template_id: number | null;
  intro_title: unknown;
}

const STATION_SQL = `
  SELECT s.id, s.house_name_th, s.house_name_en, s.house_name_zh, s.lat, s.lng, s.game_type,
         s.force_fallback, s.plant_change, s.active, s.closed_reason, s.updated_at,
         ss.plant_id, COALESCE(ss.host_mascot, t.host_mascot) AS host_mascot,
         p.name_th AS plant_th, p.name_en AS plant_en, p.name_zh AS plant_zh, p.scientific,
         COALESCE(t.art_url, t2.art_url) AS art_url, COALESCE(t.id, t2.id) AS template_id,
         JSON_EXTRACT(si.content, '$.title') AS intro_title
    FROM stations s
    LEFT JOIN station_intro si ON si.station_id = s.id
    LEFT JOIN season_stations ss ON ss.station_id = s.id AND ss.season_id = ?
    LEFT JOIN plants p ON p.id = ss.plant_id
    LEFT JOIN card_templates t ON t.id = ss.card_template_id
    LEFT JOIN card_templates t2 ON ss.card_template_id IS NULL AND t2.season_id = ss.season_id
                               AND t2.plant_id = ss.plant_id AND t2.station_id = s.id`;

export const stationRows = (db: Db, seasonId: number) => q<StationRow>(db, `${STATION_SQL} ORDER BY s.id`, [seasonId]);
export const stationRow = (db: Db, seasonId: number, id: number) =>
  one<StationRow>(db, `${STATION_SQL} WHERE s.id = ?`, [seasonId, id]);

const num = (v: unknown) => (v == null ? null : Number(v));

export const stationFallback = (stationId: number, cfg: GameConfig): GameId =>
  cfg.fallback_game ?? fallbackOptions(stationId)[0];

export async function liveFallback(db: Db, stationId: number, at: Date): Promise<GameId> {
  return stationFallback(stationId, (await liveConfig(db, targetOfStation(stationId), at)).config);
}

export async function withLiveFallback<T extends { id: number }>(
  db: Db,
  rows: T[],
  at: Date,
): Promise<(T & { fallback_game: GameId })[]> {
  return Promise.all(rows.map(async (r) => ({ ...r, fallback_game: await liveFallback(db, Number(r.id), at) })));
}

export function toStationView(r: StationRow & { fallback_game: GameId }): StationView {
  const title = textsOf(json<unknown>(r.intro_title, null));
  return {
    id: Number(r.id),
    name: i18n(r.house_name_th, r.house_name_en, r.house_name_zh),
    ...(title && Object.keys(title).length ? { title } : null),
    lat: num(r.lat),
    lng: num(r.lng),
    active: !!Number(r.active),
    closed_reason: r.closed_reason,
    game: r.game_type as GameId,
    fallback_game: r.fallback_game,
    force_fallback: !!Number(r.force_fallback),
    // a station with no season row yet still shows on the map; pruk hosts by default
    mascot: (r.host_mascot ?? 'pruk') as MascotId,
    plant: {
      id: Number(r.plant_id ?? 0),
      name: i18n(r.plant_th, r.plant_en, r.plant_zh),
      scientific: r.scientific ?? '',
      art: r.art_url ?? null,
    },
  };
}

/** Great-circle distance in metres. */
export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Nearest other active station by coordinates; null when this station or every open one has no coordinates. */
export async function nearestOpen(db: Db, stationId: number): Promise<number | null> {
  const rows = await q<{ id: number; lat: number | null; lng: number | null; active: number }>(
    db,
    'SELECT id, lat, lng, active FROM stations',
  );
  const me = rows.find((r) => Number(r.id) === stationId);
  if (!me || me.lat == null || me.lng == null) return null;
  const from = { lat: Number(me.lat), lng: Number(me.lng) };
  let best: { id: number; d: number } | null = null;
  for (const r of rows) {
    if (Number(r.id) === stationId || !Number(r.active) || r.lat == null || r.lng == null) continue;
    const d = distanceM(from, { lat: Number(r.lat), lng: Number(r.lng) });
    if (!best || d < best.d) best = { id: Number(r.id), d };
  }
  return best?.id ?? null;
}

export const stationClosed = async (db: Db, stationId: number) =>
  conflict('STATION_CLOSED', 'Station is closed', {
    station_id: stationId,
    nearest_open: await nearestOpen(db, stationId),
  });

/** Plays of the user per station on the Bangkok day (all runs: 3 per station per day, 04 §4). Voided plays still count. */
export async function playsTodayByStation(db: Db, userId: number, s: Settings, at: Date): Promise<Map<number, number>> {
  const rows = await q<{ station_id: number; n: number }>(
    db,
    `SELECT station_id, COUNT(*) AS n FROM plays
      WHERE user_id = ? AND play_date = ? AND station_id IS NOT NULL GROUP BY station_id`,
    [userId, today(s, at)],
  );
  return new Map(rows.map((r) => [Number(r.station_id), Number(r.n)]));
}

/**
 * Progress of the 10 stations in a run:
 *  passed/perfect = a play at the station in this run (every play gives a card, step 0 too; voided plays ignored),
 *  perfect = best step 10; ready = no play yet but an unexpired check-in token; locked = otherwise
 *  (also after the token ran out without a play: the player scans again).
 *  checkin = the newest unexpired token of this run at the station, whatever the state (replays need it too).
 */
export async function runProgress(
  db: Db,
  run: { id: number; user_id: number },
  s: Settings,
  at: Date,
  onlyStation?: number,
): Promise<RunStationProgress[]> {
  const stations = await q<{ id: number }>(
    db,
    onlyStation ? 'SELECT id FROM stations WHERE id = ?' : 'SELECT id FROM stations ORDER BY id',
    onlyStation ? [onlyStation] : [],
  );
  const best = await q<{ station_id: number; best: number }>(
    db,
    `SELECT station_id, MAX(step) AS best FROM plays
      WHERE run_id = ? AND station_id IS NOT NULL AND review_status <> 'voided' GROUP BY station_id`,
    [run.id],
  );
  const bestBy = new Map(best.map((r) => [Number(r.station_id), Number(r.best)]));
  const tokens = await q<{ station_id: number; token: string; expires_at: Date }>(
    db,
    'SELECT station_id, token, expires_at FROM checkins WHERE run_id = ? AND expires_at > ? ORDER BY expires_at DESC, id DESC',
    [run.id, at],
  );
  const tokenBy = new Map<number, { token: string; expires_at: string }>();
  for (const t of tokens) {
    const sid = Number(t.station_id);
    if (!tokenBy.has(sid)) tokenBy.set(sid, { token: t.token, expires_at: new Date(t.expires_at).toISOString() });
  }
  const played = await playsTodayByStation(db, Number(run.user_id), s, at);
  return stations.map(({ id }) => {
    const sid = Number(id);
    const b = bestBy.has(sid) ? bestBy.get(sid)! : null;
    const tok = tokenBy.get(sid) ?? null;
    const state: StationState = b != null ? (b >= 10 ? 'perfect' : 'passed') : tok ? 'ready' : 'locked';
    const n = played.get(sid) ?? 0;
    return {
      station_id: sid,
      state,
      best_step: b,
      plays_today: n,
      plays_left: playsLeft(n, s.replays_per_day),
      checkin: tok,
    };
  });
}
