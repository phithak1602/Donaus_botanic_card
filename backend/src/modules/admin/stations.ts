// AdminStations + AdminQRPrint (08). Roles admin and staff both manage stations (staff only lose finance + settings).
// Every change is written to audit_log in the same transaction.
import { Router } from 'express';
import { z } from 'zod';
import type { AdminStationRow, QrPrintRow, Settings } from '@bcq/shared';
import { exec, getPool, one, q, tx, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { ah, bad, notFound } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { now, startOfToday } from '../../lib/time';
import { settings } from '../../settings';
import { rotateSecrets, stationQrText } from '../checkins/qr';
import { contentSeason, i18n } from '../stations/content';
import { fallbackOptions, stationRows, toStationView, withLiveFallback } from '../stations/service';
import { cameraIssues } from './camera';
import { liveByStation } from './live';
import { staffSession } from './staff';

export const adminStationsRouter = Router();

/** AdminStationRow with its optional extras filled: allowed fallback games, players with a live token now. */
export type AdminStationOut = AdminStationRow &
  Required<Pick<AdminStationRow, 'fallback_options' | 'active_now' | 'camera_pct'>>;

async function adminRows(db: Db, s: Settings, at: Date, onlyId?: number): Promise<AdminStationOut[]> {
  const rows = await withLiveFallback(
    db,
    (await stationRows(db, await contentSeason(db, at))).filter((r) => onlyId == null || Number(r.id) === onlyId),
    at,
  );
  const from = startOfToday(s, at);
  const counts = await q<{ station_id: number; today: number }>(
    db,
    'SELECT station_id, COUNT(*) AS today FROM checkins WHERE created_at >= ? AND created_at < ? GROUP BY station_id',
    [from, new Date(from.getTime() + 24 * 3600_000)],
  );
  const by = new Map(counts.map((c) => [Number(c.station_id), Number(c.today)]));
  const [live, camera] = await Promise.all([liveByStation(db, at), cameraIssues(db, s, at)]);
  return rows.map((r) => ({
    ...toStationView(r),
    plant_change: r.plant_change,
    checkins_today: by.get(Number(r.id)) ?? 0,
    updated_at: new Date(r.updated_at).toISOString(),
    fallback_options: fallbackOptions(Number(r.id)),
    active_now: live.get(Number(r.id)) ?? 0,
    camera_pct: Number(r.active) && !Number(r.force_fallback) ? (camera.get(Number(r.id)) ?? null) : null,
  }));
}

adminStationsRouter.get(
  '/admin/stations',
  ...staffSession(),
  ah(async (_req, res) => {
    res.json(await adminRows(getPool(), await settings(), now()));
  }),
);

const patchBody = z
  .object({
    active: z.boolean().optional(),
    closed_reason: z.string().trim().max(160).nullable().optional(),
    force_fallback: z.boolean().optional(),
    lat: z.number().min(-90).max(90).nullable().optional(),
    lng: z.number().min(-180).max(180).nullable().optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, { message: 'nothing to change' });

const PATCH_COLS = ['active', 'closed_reason', 'force_fallback', 'lat', 'lng'] as const;

adminStationsRouter.patch(
  '/admin/stations/:id',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    if (req.body && typeof req.body === 'object' && 'fallback_game' in req.body) {
      throw bad('FALLBACK_MOVED', 'The fallback game is now changed on the station config page');
    }
    const body = parse(patchBody, req.body);
    const change: Record<string, unknown> = { ...body };
    if (change.closed_reason === '') change.closed_reason = null;
    // reopening clears the closed note unless one is sent
    if (body.active === true && body.closed_reason === undefined) change.closed_reason = null;

    await tx(async (conn) => {
      const before = await one(conn, `SELECT id, ${PATCH_COLS.join(', ')} FROM stations WHERE id = ? FOR UPDATE`, [id]);
      if (!before) throw notFound('STATION_NOT_FOUND');
      const cols = PATCH_COLS.filter((c) => c in change);
      const vals = cols.map((c) => (typeof change[c] === 'boolean' ? (change[c] ? 1 : 0) : change[c]));
      await exec(conn, `UPDATE stations SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [...vals, id]);
      const was: Record<string, unknown> = {};
      for (const c of cols)
        was[c] =
          before[c] == null
            ? null
            : ['active', 'force_fallback'].includes(c)
              ? !!Number(before[c])
              : c === 'lat' || c === 'lng'
                ? Number(before[c])
                : before[c];
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'station_update',
        target: `station:${id}`,
        payload: { before: was, after: change },
      });
    });
    const [row] = await adminRows(getPool(), await settings(), now(), id);
    res.json(row);
  }),
);

/** Emergency rotation: new qr_secret, so every printed code of the station (today and tomorrow) stops working. */
async function rotate(staffId: number, ids?: number[]) {
  return tx(async (conn) => {
    const done = await rotateSecrets(conn, ids);
    if (!done.length) throw notFound('STATION_NOT_FOUND');
    await audit(conn, {
      actorType: 'staff',
      actorId: staffId,
      action: 'qr_rotate',
      target: ids ? `station:${ids.join(',')}` : 'stations:all',
      payload: { stations: done },
    });
    return done;
  });
}

adminStationsRouter.post(
  '/admin/stations/qr/rotate',
  ...staffSession(),
  ah(async (req, res) => {
    const done = await rotate(req.staff!.sub);
    res.json({ ok: true, rotated: done.length });
  }),
);

adminStationsRouter.post(
  '/admin/stations/:id/qr/rotate',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const done = await rotate(req.staff!.sub, [id]);
    res.json({ ok: true, rotated: done.length });
  }),
);

/** The fixed station codes to print and stick at the stations (they change only with a "เปลี่ยนรหัส QR" rotation). */
adminStationsRouter.get(
  '/admin/stations/qr-print',
  ...staffSession(),
  ah(async (_req, res) => {
    const db = getPool();
    const rows = await q<{
      id: number;
      house_name_th: string;
      house_name_en: string | null;
      house_name_zh: string | null;
      qr_secret: string;
      active: number;
    }>(db, 'SELECT id, house_name_th, house_name_en, house_name_zh, qr_secret, active FROM stations ORDER BY id');
    const out: QrPrintRow[] = rows.map((r) => ({
      station_id: Number(r.id),
      name: i18n(r.house_name_th, r.house_name_en, r.house_name_zh),
      qr: stationQrText(r.qr_secret, Number(r.id)),
      active: !!Number(r.active),
    }));
    // viewing the codes (AdminStations panel, print preview) is not audited; printing is: POST …/qr-print/printed
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);

/** AdminQRPrint calls this when the sheet is printed (print button / browser print): one qr_print audit row. */
adminStationsRouter.post(
  '/admin/stations/qr-print/printed',
  ...staffSession(),
  ah(async (req, res) => {
    const n = await one<{ n: number }>(getPool(), 'SELECT COUNT(*) AS n FROM stations');
    await audit(getPool(), {
      actorType: 'staff',
      actorId: req.staff!.sub,
      action: 'qr_print',
      target: 'stations',
      payload: { stations: Number(n?.n ?? 0) },
    });
    res.json({ ok: true });
  }),
);
