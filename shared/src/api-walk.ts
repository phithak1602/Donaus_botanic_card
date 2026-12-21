// REST contract, phase 2 (map, scan, check-in, station brief, plant signs, admin stations). docs/07-api.md.
// Texts that staff edit come in all 3 languages (I18nText); the page picks the current language.
import type { StationIntro } from './station-content';
import type { CardView, GameId, I18nText, MascotId, Mode, DifficultyParams, PlantContent } from './types';

export type StationState = 'locked' | 'ready' | 'passed' | 'perfect';

/** GET /stations (public, cacheable): the 10 greenhouses of the live season. */
export interface StationView {
  id: number;
  name: I18nText;
  title?: I18nText;
  lat: number | null;
  lng: number | null;
  active: boolean;
  closed_reason: string | null;
  game: GameId;
  fallback_game: GameId;
  force_fallback: boolean;
  mascot: MascotId;
  plant: { id: number; name: I18nText; scientific: string; art: string | null };
}

/** Per-station progress of the current run (added to RunView.stations by GET /me/run/current). */
export interface RunStationProgress {
  station_id: number;
  state: StationState;
  /** best step reached in this run, null = not passed */
  best_step: number | null;
  plays_today: number;
  plays_left: number;
  /** valid check-in token (state ready), else null */
  checkin: { token: string; expires_at: string } | null;
}

/** GET /checkins/mock-qr (not production; else 404): today's QR text of every open station,
 *  for the Scanner's mock scan buttons */
export interface MockStationQrResponse {
  stations: { id: number; qr: string }[];
}

/** POST /checkins {qr} */
export interface CheckinRequest {
  qr: string;
  lat?: number | null;
  lng?: number | null;
  accuracy?: number | null;
}
export type CheckinResponse =
  | {
      kind: 'station';
      station_id: number;
      token: string;
      expires_at: string;
      plays_left: number;
      /** +20 the first time this station is checked in during the run, else 0 */
      gp_awarded: number;
    }
  | { kind: 'sign'; plant_id: number; first_time: boolean; gp_awarded: number };
/**
 * Errors: QR_INVALID (bad signature / yesterday's code / unknown) · STATION_CLOSED (details.nearest_open: station id | null)
 * · REPLAY_LIMIT (details.plays_today) · RUN_EXPIRED · NO_RUN
 * · LOCATION_REQUIRED (400, settings.play_zone on and no position) · OUT_OF_ZONE (403, details.distance_m, allowed_m)
 */

/** GET /stations/:id/brief — Station + GameIntro (needs a player session). */
export interface StationBrief {
  station: StationView;
  /** the card as a shadow (Station) and its content */
  card: CardView;
  /** 3 short facts for the intro, current language first is the page's job */
  facts: Record<'th' | 'en' | 'zh', string[]>;
  mascot: MascotId;
  mascot_lines: Record<'th' | 'en' | 'zh', string[]> | null;
  mode: Mode;
  /** difficulty params of the station game and of its fallback for the run's mode, from the game config version */
  params: DifficultyParams;
  fallback_params: DifficultyParams;
  config_version: number;
  /** plant content handed to the game through props */
  plant: Record<'th' | 'en' | 'zh', PlantContent>;
  progress: RunStationProgress;
  intro: StationIntro | null;
}

/** GET /signs/:plantId — SignScan after a plant sign QR (BCQ:P:<plantId>). */
export interface SignView {
  plant_id: number;
  card: CardView;
  /** already scanned this season before the latest scan */
  scanned_before: boolean;
  gp_awarded: number;
  /** stations where this plant is the station card, for "where to find" */
  station_id: number | null;
  /** (added) the player has scanned this sign this season */
  scanned?: boolean;
  /** (added) signs scanned this season / plants with a card this season, for "ป้าย 7/25" */
  signs_scanned?: number;
  signs_total?: number;
}

// ── admin (staff session, Thai only) ──
export interface StaffLoginRequest {
  username: string;
  password: string;
}
export interface StaffMe {
  id: number;
  username: string;
  display_name: string;
  role: 'admin' | 'staff';
}
export interface AdminStationRow extends StationView {
  plant_change: 'staff' | 'needs_art' | 'fixed';
  /** check-ins today (Bangkok) */
  checkins_today: number;
  updated_at: string;
  /** (added) fallback games allowed at this station (05), for the select box */
  fallback_options?: GameId[];
  /** (added) players holding an unexpired check-in token here ("คนอยู่ตอนนี้") */
  active_now?: number;
  camera_pct?: number | null;
}
export interface AdminStationPatch {
  active?: boolean;
  closed_reason?: string | null;
  fallback_game?: GameId;
  force_fallback?: boolean;
  lat?: number | null;
  lng?: number | null;
}
/** One outdoor explorer spot (E1–E3) in the back office (AdminStations ◇ rows; staff session). */
export interface AdminExploreSpot {
  id: number;
  /** E1, E2, E3 */
  code: string;
  plant: { id: number; name_th: string; scientific: string };
  /** null until staff enter them (the player app cannot alert / check the distance then) */
  lat: number | null;
  lng: number | null;
  /** explore_spots.radius_m as stored */
  radius_m: number;
  /** what players get: max(radius_m, settings.explore_radius_m) */
  effective_radius_m: number;
  active: boolean;
  /** the plant's explorer card in the season on the map; null = players do not see the spot */
  card: { template_id: number; card_no: string; review_status: 'draft' | 'review' | 'approved' | 'returned'; art: string | null } | null;
  /** explorer plays at this spot today (Bangkok) and distinct players */
  plays_today: number;
  players_today: number;
  /** players with an explorer play here in the last settings.checkin_token_minutes (a station's "อยู่ตอนนี้" window) */
  players_now: number;
}
/** GET /admin/explore-spots */
export interface AdminExploreSpotsResponse {
  /** the season on the map (whose explorer cards the spots show) */
  season_id: number;
  /** settings.explore_radius_m: the smallest radius players get */
  min_radius_m: number;
  /** distinct players_now over every spot (the ◇ row's "อยู่ตอนนี้") */
  players_now: number;
  spots: AdminExploreSpot[];
  /** plants a spot can show: the ones with an explorer card in that season (spot_id = the spot showing it now) */
  plant_options: { id: number; name_th: string; scientific: string; template_id: number; card_no: string; spot_id: number | null }[];
}
/** PATCH /admin/explore-spots/:id — at least one field. Errors: SPOT_NOT_FOUND · PLANT_NOT_FOUND · NO_EXPLORER_CARD · PLANT_IN_USE */
export interface AdminExploreSpotPatch {
  active?: boolean;
  lat?: number | null;
  lng?: number | null;
  radius_m?: number;
  plant_id?: number;
}

/** GET /admin/stations/qr-print · the fixed station codes (printed once, stuck at the stations) */
export interface QrPrintRow {
  station_id: number;
  name: I18nText;
  /** the text to encode (BCQ:S:<id>:<sig>) */
  qr: string;
  /** (added) station open now (a closed one can still be printed) */
  active?: boolean;
}
