// GET /me/gp-ledger?cursor=&limit=&filter= (GPHistory): the player's gp_ledger rows, newest first, cursor = last id.
import { Router } from 'express';
import { z } from 'zod';
import type { Lang, LedgerItem, LedgerPage, LedgerReasonCode } from '@bcq/shared';
import { getPool, one, q, type Db } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah } from '../../lib/errors';
import { balance } from '../../lib/ledger';
import { parse, playerLang } from '../../lib/http';
import { now } from '../../lib/time';
import { sessionUser } from '../users/service';
import { i18n, reservedGp } from '../redemptions/service';

export const ledgerRouter = Router();

const pageQuery = z.object({
  cursor: z
    .string()
    .regex(/^\d{1,19}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  filter: z.enum(['all', 'in', 'out']).default('all'),
});

interface Row {
  id: number;
  delta: number;
  reason: LedgerReasonCode;
  ref_type: string | null;
  ref_id: number | null;
  note: string | null;
  created_at: Date;
  bal: number;
}

/** Labels for the rows: station of a check-in/play, plant of an explorer play / sign scan, shop + reward of a redemption, staff note. */
async function details(db: Db, rows: Row[], lang: Lang): Promise<Map<number, LedgerItem['detail']>> {
  const out = new Map<number, LedgerItem['detail']>();
  const ids = (t: string) => [...new Set(rows.filter((r) => r.ref_type === t && r.ref_id != null).map((r) => Number(r.ref_id)))];
  const inList = (n: number) => Array(n).fill('?').join(',');

  const checkins = ids('checkin');
  const plays = ids('play');
  const reds = ids('redemption');
  const signs = ids('sign'); // ref_id = plants.id (signs/service.ts)
  type PlantName = { name_th: string; name_en: string | null; name_zh: string | null };
  const [ci, pl, rd, sg] = await Promise.all([
    checkins.length ? q<{ id: number; station_id: number }>(db, `SELECT id, station_id FROM checkins WHERE id IN (${inList(checkins.length)})`, checkins) : [],
    plays.length
      ? q<{ id: number; station_id: number | null } & Partial<PlantName>>(
          db,
          `SELECT p.id, p.station_id, pl.name_th, pl.name_en, pl.name_zh
           FROM plays p LEFT JOIN explore_spots e ON e.id = p.spot_id LEFT JOIN plants pl ON pl.id = e.plant_id
           WHERE p.id IN (${inList(plays.length)})`,
          plays,
        )
      : [],
    reds.length
      ? q<any>(
          db,
          `SELECT r.id, s.name_th AS s_th, s.name_en AS s_en, s.name_zh AS s_zh, w.name_th AS w_th, w.name_en AS w_en, w.name_zh AS w_zh
           FROM redemptions r LEFT JOIN shops s ON s.id = r.shop_id LEFT JOIN rewards w ON w.id = r.reward_id
           WHERE r.id IN (${inList(reds.length)})`,
          reds,
        )
      : [],
    signs.length ? q<{ id: number } & PlantName>(db, `SELECT id, name_th, name_en, name_zh FROM plants WHERE id IN (${inList(signs.length)})`, signs) : [],
  ]);
  const plantName = (p: Partial<PlantName>) => (lang === 'en' ? p.name_en : lang === 'zh' ? p.name_zh : null) || p.name_th || null;
  const ciMap = new Map(ci.map((x) => [Number(x.id), Number(x.station_id)]));
  const plMap = new Map(pl.map((x) => [Number(x.id), x.station_id == null ? null : Number(x.station_id)]));
  const spotPlant = new Map(pl.map((x) => [Number(x.id), plantName(x)]));
  const signPlant = new Map(sg.map((x) => [Number(x.id), plantName(x)]));
  const rdMap = new Map(rd.map((x: any) => [Number(x.id), x]));

  for (const r of rows) {
    const id = Number(r.ref_id);
    let d: LedgerItem['detail'] = null;
    if (r.ref_type === 'checkin' && ciMap.has(id)) d = { station: ciMap.get(id)! };
    else if (r.ref_type === 'play' && plMap.get(id) != null) d = { station: plMap.get(id)! };
    else if (r.ref_type === 'play' && spotPlant.get(id)) d = { plant: spotPlant.get(id)! };
    else if (r.ref_type === 'sign' && signPlant.get(id)) d = { plant: signPlant.get(id)! };
    else if (r.ref_type === 'redemption' && rdMap.has(id)) {
      const x = rdMap.get(id);
      d = {};
      if (x.s_th) d.shop = i18n(x.s_th, x.s_en, x.s_zh);
      if (x.w_th) d.reward = i18n(x.w_th, x.w_en, x.w_zh);
    }
    if (r.reason === 'staff_adjust' && r.note) d = { ...(d ?? {}), note: r.note };
    out.set(Number(r.id), d && Object.keys(d).length ? d : null);
  }
  return out;
}

/** End of the season covering `at` (live first): GP is usable until then (04 §5). */
async function seasonEnd(db: Db, at: Date): Promise<string | null> {
  const r = await one<{ ends_at: Date }>(
    db,
    "SELECT ends_at FROM seasons WHERE starts_at <= ? AND ends_at > ? AND status <> 'ended' ORDER BY (status = 'live') DESC, starts_at DESC LIMIT 1",
    [at, at],
  );
  return r ? new Date(r.ends_at).toISOString() : null;
}

ledgerRouter.get(
  '/me/gp-ledger',
  requirePlayer,
  ah(async (req, res) => {
    const { cursor, limit, filter } = parse(pageQuery, req.query);
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const userId = Number(u.id);
    const at = now();
    // running balance over the player's whole ledger (window function: MariaDB 10.2+ / MySQL 8), then page it
    const where = [cursor ? 'id < ?' : '1=1', filter === 'in' ? 'delta > 0' : filter === 'out' ? 'delta < 0' : '1=1'].join(' AND ');
    const rows = await q<Row>(
      db,
      `SELECT * FROM (
         SELECT id, delta, reason, ref_type, ref_id, note, created_at,
                SUM(delta) OVER (ORDER BY id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS bal
         FROM gp_ledger WHERE user_id = ?
       ) t WHERE ${where} ORDER BY id DESC LIMIT ?`,
      [userId, ...(cursor ? [cursor] : []), limit + 1],
    );
    const more = rows.length > limit;
    const page = more ? rows.slice(0, limit) : rows;
    const det = await details(db, page, playerLang(req, u.locale));
    const [bal, reserved, expires] = await Promise.all([balance(db, userId), reservedGp(db, userId, at), seasonEnd(db, at)]);
    const out: LedgerPage = {
      items: page.map((r) => ({
        id: Number(r.id),
        delta: Number(r.delta),
        reason: r.reason,
        ref: r.ref_type ? { type: r.ref_type, id: r.ref_id == null ? null : Number(r.ref_id) } : null,
        detail: det.get(Number(r.id)) ?? null,
        created_at: new Date(r.created_at).toISOString(),
        balance_after: Number(r.bal),
      })),
      next_cursor: more ? String(page[page.length - 1].id) : null,
      gp_balance: bal,
      reserved,
      expires_at: expires,
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);
