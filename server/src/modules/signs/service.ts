// Plant sign QR (BCQ:P:<plantId>, fixed, not rotated): +settings.gp_sources.scan GP once per plant per season
// (04 §5 "+5 / ชนิด"). Needs a usable run, like a station check-in (04 §10). Every scan is also kept in
// audit_log (actor player) so GET /signs/:plantId can tell whether the latest scan was the first one.
// Phase 3: a knowledge / heritage sign also gives its card (user_cards, with a serial), which counts toward the
// season set (all species → set bonus + secret card, awarded here or by POST /plays, whichever completes it).
import type { CheckinResponse, Lang, SignView } from '@bcq/shared';
import { exec, getPool, json, one, tx, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { bad, notFound } from '../../lib/errors';
import { addGp } from '../../lib/ledger';
import { settings } from '../../settings';
import { requireUsableRun, usableRun } from '../runs/service';
import { buildCard, contentSeason, ownedCard, plantById, seasonById, templateForPlant } from '../stations/content';
import { awardBonuses, grantSignCard } from '../cards/service';

const signTarget = (plantId: number) => `plant:${plantId}`;

export async function scanSign(userId: number, plantId: number, at: Date): Promise<Extract<CheckinResponse, { kind: 'sign' }>> {
  const s = await settings();
  const db = getPool();
  // a sign of a plant without a card this season is not one of ours
  const run0 = await usableRun(db, userId, at);
  const tplSeason = run0 ? Number(run0.season_id) : await contentSeason(db, at);
  if (!(await templateForPlant(db, tplSeason, plantId))) throw bad('QR_INVALID', 'QR code is not valid', { reason: 'invalid' });
  const run = await requireUsableRun(db, userId, at);
  const seasonId = Number(run.season_id);
  return tx(async (conn) => {
    const r = await exec(conn, 'INSERT IGNORE INTO sign_scans (user_id, plant_id, season_id, scanned_at) VALUES (?, ?, ?, ?)', [
      userId,
      plantId,
      seasonId,
      at,
    ]);
    const first = r.affectedRows === 1;
    let gp = 0;
    if (first) {
      gp = s.gp_sources.scan;
      await addGp(conn, { userId, delta: gp, reason: 'scan', refType: 'sign', refId: plantId, seasonId });
    }
    // knowledge / heritage signs give their card (04 §3); holding every species gives the set bonus + secret card
    const tpl = await templateForPlant(conn, seasonId, plantId);
    const cardCreated = tpl ? await grantSignCard(conn, { userId, tpl, at, s }) : false;
    const bonuses = cardCreated ? await awardBonuses(conn, { userId, seasonId, run: { id: Number(run.id) }, at, s, note: `sign:${plantId}` }) : [];
    await audit(conn, {
      actorType: 'player',
      actorId: userId,
      action: 'sign_scan',
      target: signTarget(plantId),
      payload: { season_id: seasonId, first_time: first, gp, card_created: cardCreated, bonuses },
    });
    return { kind: 'sign' as const, plant_id: plantId, first_time: first, gp_awarded: gp };
  });
}

/** SignView with the optional counts filled (contract additions). */
export type SignViewOut = Required<Pick<SignView, 'scanned' | 'signs_scanned' | 'signs_total'>> & SignView;

export async function signView(db: Db, userId: number, plantId: number, lang: Lang, at: Date): Promise<SignViewOut> {
  const s = await settings();
  const run = await usableRun(db, userId, at);
  const seasonId = run ? Number(run.season_id) : await contentSeason(db, at);
  const [plant, tpl, season] = await Promise.all([plantById(db, plantId), templateForPlant(db, seasonId, plantId), seasonById(db, seasonId)]);
  if (!plant || !tpl) throw notFound('PLANT_NOT_FOUND');
  const owned = await ownedCard(db, userId, Number(tpl.id));
  const scan = await one(db, 'SELECT scanned_at FROM sign_scans WHERE user_id = ? AND plant_id = ? AND season_id = ?', [userId, plantId, seasonId]);
  const last = await one<{ payload: unknown }>(
    db,
    "SELECT payload FROM audit_log WHERE actor_type = 'player' AND actor_id = ? AND action = 'sign_scan' AND target = ? ORDER BY id DESC LIMIT 1",
    [userId, signTarget(plantId)],
  );
  const lastScan = json<{ season_id?: number; first_time?: boolean; gp?: number } | null>(last?.payload, null);
  const lastThisSeason = lastScan && Number(lastScan.season_id) === seasonId ? lastScan : null;
  const station = await one<{ station_id: number }>(db, 'SELECT station_id FROM season_stations WHERE season_id = ? AND plant_id = ? LIMIT 1', [
    seasonId,
    plantId,
  ]);
  const counts = await one<{ scanned: number; total: number }>(
    db,
    `SELECT (SELECT COUNT(*) FROM sign_scans WHERE user_id = ? AND season_id = ?) AS scanned,
            (SELECT COUNT(DISTINCT plant_id) FROM card_templates WHERE season_id = ?) AS total`,
    [userId, seasonId, seasonId],
  );
  return {
    plant_id: plantId,
    card: buildCard({ template: tpl, plant, season, owned, lang }, s),
    scanned_before: lastThisSeason ? !lastThisSeason.first_time : !!scan,
    gp_awarded: lastThisSeason ? Number(lastThisSeason.gp ?? 0) : 0,
    station_id: station ? Number(station.station_id) : tpl.station_id == null ? null : Number(tpl.station_id),
    scanned: !!scan,
    signs_scanned: Number(counts?.scanned ?? 0),
    signs_total: Number(counts?.total ?? 0),
  };
}
