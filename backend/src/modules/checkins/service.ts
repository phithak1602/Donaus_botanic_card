// Check-in at a station (03 §3, 04 §10): the station's signed QR (fixed, see qr.ts) → a 30-minute token bound to
// user + station + run.
// The first check-in of a station in a run gives settings.gp_sources.checkin GP (ledger, same transaction).
import type { CheckinResponse, Settings } from '@bcq/shared';
import {
  inPlayZone,
  metresOutsideZone,
  parseQr,
  playsLeft,
  targetOfStation,
  validPlayZone,
  zoneAllowanceM,
} from '@bcq/shared';
import { exec, getPool, one, tx, type Db } from '../../db';
import { AppError, bad, conflict } from '../../lib/errors';
import { token43 } from '../../lib/http';
import { addGp } from '../../lib/ledger';
import { addMinutes, now, today } from '../../lib/time';
import { settings } from '../../settings';
import { liveConfig } from '../game-config/service';
import { requireUsableRun } from '../runs/service';
import { scanSign } from '../signs/service';
import { stationClosed } from '../stations/service';
import { verifyQrSignature } from './qr';

/** QR_INVALID; details.reason: invalid (unknown / tampered / not ours / an old daily code / a rotated secret). */
const qrInvalid = (reason: 'invalid') => bad('QR_INVALID', 'QR code is not valid', { reason });

export interface CheckinPosition {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
}

const NO_POSITION: CheckinPosition = { lat: null, lng: null, accuracy: null };

export function checkPlayZone(s: Pick<Settings, 'play_zone'>, pos: CheckinPosition): void {
  const zone = validPlayZone(s.play_zone);
  if (!zone || !zone.enabled) return;
  if (pos.lat == null || pos.lng == null) throw bad('LOCATION_REQUIRED', 'The device position is needed to check in');
  const fix = { lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy };
  if (inPlayZone(zone, fix)) return;
  throw new AppError('OUT_OF_ZONE', 403, 'Outside the play area', {
    distance_m: Math.round(metresOutsideZone(zone, fix)),
    allowed_m: Math.round(zoneAllowanceM(zone, pos.accuracy)),
  });
}

export async function checkin(userId: number, qr: string, pos: CheckinPosition = NO_POSITION): Promise<CheckinResponse> {
  const s = await settings();
  const db = getPool();
  const at = now();
  const parsed = parseQr(qr);
  if (parsed.kind === 'invalid') throw qrInvalid('invalid');
  if (parsed.kind === 'sign') return scanSign(userId, parsed.plantId, at);

  const st = await one<{ id: number; active: number; qr_secret: string }>(db, 'SELECT id, active, qr_secret FROM stations WHERE id = ?', [
    parsed.stationId,
  ]);
  if (!st) throw qrInvalid('invalid');
  if (!verifyQrSignature(st.qr_secret, Number(st.id), parsed.sig)) throw qrInvalid('invalid');
  checkPlayZone(s, pos);
  if (!Number(st.active)) throw await stationClosed(db, Number(st.id));

  const run = await requireUsableRun(db, userId, at);
  const stationId = Number(st.id);
  const version = await liveConfig(db, targetOfStation(stationId), at);
  return tx(async (conn) => {
    // one check-in at a time per run: the "first of run" GP cannot be given twice
    await exec(conn, 'SELECT id FROM runs WHERE id = ? FOR UPDATE', [run.id]);
    const played = await one<{ n: number }>(conn, 'SELECT COUNT(*) AS n FROM plays WHERE user_id = ? AND station_id = ? AND play_date = ?', [
      userId,
      stationId,
      today(s, at),
    ]);
    const playsToday = Number(played?.n ?? 0);
    if (playsToday >= s.replays_per_day) {
      throw conflict('REPLAY_LIMIT', 'No plays left today at this station', { station_id: stationId, plays_today: playsToday });
    }
    const prior = await one(conn, 'SELECT id FROM checkins WHERE run_id = ? AND station_id = ? LIMIT 1', [run.id, stationId]);
    const token = token43();
    const expiresAt = addMinutes(at, s.checkin_token_minutes);
    const r = await exec(
      conn,
      `INSERT INTO checkins (user_id, run_id, station_id, token, expires_at, first_of_run, config_version_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, run.id, stationId, token, expiresAt, prior ? 0 : 1, version.id, at],
    );
    let gp = 0;
    if (!prior) {
      gp = s.gp_sources.checkin;
      await addGp(conn, { userId, delta: gp, reason: 'checkin', refType: 'checkin', refId: r.insertId, seasonId: Number(run.season_id) });
    }
    return {
      kind: 'station' as const,
      station_id: stationId,
      token,
      expires_at: expiresAt.toISOString(),
      plays_left: playsLeft(playsToday, s.replays_per_day),
      gp_awarded: gp,
    };
  });
}

export interface ValidCheckin {
  id: number;
  user_id: number;
  run_id: number;
  station_id: number;
  season_id: number;
  play_mode: 'easy' | 'medium' | 'hard';
  config_version_id: number | null;
  created_at: Date;
  expires_at: Date;
}

export type CheckinCheck =
  | { ok: true; checkin: ValidCheckin }
  | { ok: false; reason: 'NOT_FOUND' | 'WRONG_USER' | 'CHECKIN_EXPIRED' | 'RUN_EXPIRED' };

/**
 * For POST /plays (phase 3): is this check-in token usable at `at`?
 * `at` defaults to now(); an offline result may pass the time its game started (03 §4).
 * The run must still be usable at `runAt` (default now()): a run past park close takes no more results.
 */
export async function checkCheckin(token: string, opts: { userId?: number; at?: Date; runAt?: Date; db?: Db } = {}): Promise<CheckinCheck> {
  const db = opts.db ?? getPool();
  const at = opts.at ?? now();
  const runAt = opts.runAt ?? now();
  if (!/^[A-Za-z0-9_-]{43}$/.test(token ?? '')) return { ok: false, reason: 'NOT_FOUND' };
  const c = await one<ValidCheckin & { run_status: string; valid_until: Date }>(
    db,
    `SELECT c.id, c.user_id, c.run_id, c.station_id, c.config_version_id, c.created_at, c.expires_at,
            r.season_id, r.play_mode, r.status AS run_status, r.valid_until
       FROM checkins c JOIN runs r ON r.id = c.run_id WHERE c.token = ?`,
    [token],
  );
  if (!c) return { ok: false, reason: 'NOT_FOUND' };
  if (opts.userId != null && Number(c.user_id) !== opts.userId) return { ok: false, reason: 'WRONG_USER' };
  if (new Date(c.expires_at).getTime() <= at.getTime()) return { ok: false, reason: 'CHECKIN_EXPIRED' };
  if (!['active', 'completed'].includes(c.run_status) || new Date(c.valid_until).getTime() <= runAt.getTime()) {
    return { ok: false, reason: 'RUN_EXPIRED' };
  }
  const { run_status: _s, valid_until: _v, ...row } = c;
  return {
    ok: true,
    checkin: {
      ...row,
      id: Number(row.id),
      user_id: Number(row.user_id),
      run_id: Number(row.run_id),
      station_id: Number(row.station_id),
      season_id: Number(row.season_id),
      config_version_id: row.config_version_id == null ? null : Number(row.config_version_id),
    },
  };
}

/** The check-in row when the token is usable now (for this user when given), else null. */
export async function validCheckin(token: string, opts: { userId?: number; at?: Date; db?: Db } = {}): Promise<ValidCheckin | null> {
  const r = await checkCheckin(token, opts);
  return r.ok ? r.checkin : null;
}
