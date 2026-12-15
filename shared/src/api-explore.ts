// REST contract, phase 4 (explorer spots + explorer plays, run summary for RunComplete, share images).
// docs/07-api.md, 03 §1 (ExplorerAlert ~25 m), 04 §3 §5 §6, 05 (explorer_lens).
import type { RunView } from './api';
import type { PlayResponse } from './api-cards';
import type { CompactEventLog, DifficultyParams, I18nText, Mode, RawResult, Tier } from './types';

/** GET /explore/spots (player session): the explorer spots (E1–E3) of the player's run season (else the season on the map). */
export interface ExploreSpot {
  id: number;
  /** E1, E2, E3 */
  code: string;
  /** plant name in every language that has text */
  name: I18nText;
  plant: { id: number; scientific: string; art: string | null };
  template_id: number;
  /** null until staff enter the coordinates: the page cannot geofence the spot then */
  lat: number | null;
  lng: number | null;
  /** distance (m) at which ExplorerAlert opens; the server accepts a play inside radius + accuracy + tolerance */
  radius_m: number;
  /** the player holds this explorer card in the season */
  found: boolean;
  /** user_cards.id when found, else null */
  card_id: number | null;
  /** the held card (null when not found) */
  best_step: number | null;
  atk: number | null;
  tier: Tier | null;
  /** explorer plays at this spot today (Bangkok) and how many are left (settings.replays_per_day); 0 left without a usable run */
  plays_today: number;
  plays_left: number;
  /** (added) the run's mode (null without a usable run) and settings.difficulty.explorer_lens[mode] for the game */
  mode?: Mode | null;
  params?: DifficultyParams;
}
export type ExploreSpotsResponse = ExploreSpot[];

/**
 * POST /explore/:spotId/plays — like POST /plays without the check-in token; the device position is checked loosely
 * against the spot. Same body for the offline queue (idempotent on client_play_id).
 */
export interface ExplorePlayRequest {
  /** always 'explorer_lens' (05) */
  game_type: 'explorer_lens';
  /** what the game reported through onEnd (raw.extra.shots = score 0..1 of each of the 3 photos) */
  raw: RawResult;
  duration_ms: number;
  events_digest: CompactEventLog | null;
  /** ISO time the game started on the device */
  client_started_at: string;
  /** idempotency key from the offline queue: the same id twice returns the first result */
  client_play_id: string;
  /** device position when the game started (Geolocation, WGS84); null when the device gave none */
  lat: number | null;
  lng: number | null;
  /** coords.accuracy in metres (null = unknown) */
  accuracy: number | null;
}

/** PlayResponse with the spot in place of the station (station_id is always null). */
export interface ExplorePlayResponse extends Omit<PlayResponse, 'station_id'> {
  station_id: null;
  spot_id: number;
  spot_code: string;
  /** distance (m, rounded) between the reported position and the spot, null when either has no coordinates */
  distance_m: number | null;
}
/**
 * Errors: NO_RUN · RUN_EXPIRED · SPOT_NOT_FOUND (404, unknown/inactive spot or no explorer card this season)
 * · TOO_FAR (409, details: distance_m, allowed_m) · GPS_REQUIRED (400, the spot has coordinates but the body has none)
 * · REPLAY_LIMIT (409, details.plays_today) · GAME_MISMATCH · CLIENT_PLAY_ID_REUSED (409) · VALIDATION · RATE_LIMITED
 */

export type RunBonusKind = 'complete_bonus' | 'perfect_bonus' | 'set_bonus';

/** GET /me/runs/:id/summary (owner; also works for the current run) — RunComplete. */
export interface RunSummary {
  run: RunView & { completed_at: string | null; season_id: number };
  /** every station of the run, in station order; not passed → best_step/atk/tier null */
  stations: {
    station_id: number;
    name: I18nText;
    passed: boolean;
    best_step: number | null;
    /** null for station 6 (heritage card) and for stations not passed */
    atk: number | null;
    tier: Tier | null;
    plays: number;
    gp: number;
  }[];
  /** explorer spots of the run's season; found_in_run = played during this run */
  explorer: {
    spot_id: number;
    code: string;
    name: I18nText;
    found_in_run: boolean;
    best_step: number | null;
    atk: number | null;
    tier: Tier | null;
    gp: number;
  }[];
  stations_passed: number;
  stations_total: number;
  /** stations of the run whose best step is 10 */
  perfect_stations: number;
  /** sum of the best step of each passed station (explorer spots not included) */
  step_sum: number;
  /** sum of the best ATK of every hero station + explorer spot of the run (before the cap) */
  total_atk: number;
  /** run score (04 §6, capped) as stored on the run, and its cap for the mode */
  run_score: number;
  run_score_cap: number;
  mode: Mode;
  /** run bonuses (+200 all 10, +300 step 10 everywhere, +100 all 25 species): awarded = paid during this run */
  bonuses: { kind: RunBonusKind; gp: number; awarded: boolean }[];
  /** GP earned during the run (ledger rows of the earning reasons between start and park close), by reason */
  gp: { total: number; by_reason: Record<string, number> };
  gp_balance: number;
  /** whole baht the balance is worth now (settings.gp_rate, rounded down) */
  discount_baht: number;
  /** solo rank of this run on today's board of the run's mode (preview, computed live; null when hidden: flagged/reported/refunded) */
  rank_today: number | null;
  /** cards whose best result comes from this run (user_cards.run_id) */
  cards_in_run: number;
  share: ShareLinks;
}

/** Share links (absolute URLs from PUBLIC_BASE_URL). image = 1200×630 PNG, page = HTML with og:image for social previews. */
export interface ShareLinks {
  image: string;
  page: string;
}
/**
 * GET /share/card/:id.png (public, id = user_cards.id) · GET /share/run/:id.png (public, id = runs.id)
 * → 1200×630 image/png (?lang=th|en|zh, default Accept-Language). 404 when the card/run does not exist (refunded runs: 404).
 * GET /share/card/:id · GET /share/run/:id → small HTML page with og:title/og:image that sends people to the app.
 * No personal data: the nickname appears only for adult players whose nickname is not under review (PDPA).
 */
