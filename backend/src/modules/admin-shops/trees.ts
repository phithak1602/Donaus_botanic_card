import { Router } from 'express';
import { z } from 'zod';
import type { AdminTreeView } from '@bcq/shared';
import { treeConfigOf, treeLeft } from '@bcq/shared';
import { exec, getPool, json, one, tx } from '../../db';
import { audit } from '../../lib/audit';
import { ah } from '../../lib/errors';
import { parse } from '../../lib/http';
import { now } from '../../lib/time';
import { reloadSettings, settings } from '../../settings';
import { staffSession } from '../admin/staff';
import { ensureTreeDay, liveTreeQrs } from '../trees/service';

export const adminTreesRouter = Router();

const KEY = 'tree_exchange';

async function adminTreeView(): Promise<AdminTreeView> {
  const s = await settings();
  const cfg = treeConfigOf(s);
  const at = now();
  const row = cfg.enabled && cfg.start_date ? await tx((conn) => ensureTreeDay(conn, s, at), 'READ COMMITTED') : null;
  const live = row ? await liveTreeQrs(getPool(), row.day, at) : 0;
  const total = await one<{ s: number }>(getPool(), 'SELECT COALESCE(SUM(given), 0) AS s FROM tree_days');
  const pickup: AdminTreeView['pickup'] = {};
  if (cfg.pickup.th) pickup.th = cfg.pickup.th;
  if (cfg.pickup.en) pickup.en = cfg.pickup.en;
  if (cfg.pickup.zh) pickup.zh = cfg.pickup.zh;
  return {
    enabled: cfg.enabled,
    open_claim: cfg.open_claim,
    start_date: cfg.start_date,
    today: row ? { quota: row.quota, given: row.given, live, left: treeLeft(row, live), price_gp: row.price_gp } : null,
    given_total: Number(total?.s ?? 0),
    total: cfg.total,
    pickup,
  };
}

adminTreesRouter.get(
  '/admin/tree',
  ...staffSession(),
  ah(async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await adminTreeView());
  }),
);

const pickupText = z.string().trim().max(120);
const treeBody = z
  .object({ enabled: z.boolean(), pickup: z.object({ th: pickupText, en: pickupText, zh: pickupText }).strict() })
  .strict()
  .refine((b) => !b.enabled || b.pickup.th !== '', {
    message: 'pickup.th is required when enabled',
    path: ['pickup', 'th'],
  });

adminTreesRouter.put(
  '/admin/tree',
  ...staffSession(),
  ah(async (req, res) => {
    const body = parse(treeBody, req.body);
    const staffId = req.staff!.sub;
    await tx(async (conn) => {
      const row = await one<{ setting_value: unknown }>(
        conn,
        'SELECT setting_value FROM settings WHERE setting_key = ? FOR UPDATE',
        [KEY],
      );
      const old = json<Record<string, unknown>>(row?.setting_value, {});
      const oldPickup = (old.pickup && typeof old.pickup === 'object' ? old.pickup : {}) as Record<string, unknown>;
      const next = { ...old, enabled: body.enabled, pickup: { ...oldPickup, ...body.pickup } };
      const at = now();
      const value = JSON.stringify(next);
      await exec(
        conn,
        `INSERT INTO settings (setting_key, setting_value, note, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE setting_value = ?, updated_by = ?, updated_at = ?`,
        [KEY, value, 'แลกต้นไม้ด้วย GP', staffId, at, value, staffId, at],
      );
      await exec(
        conn,
        'INSERT INTO settings_history (setting_key, old_value, new_value, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)',
        [KEY, JSON.stringify(old), value, staffId, at],
      );
      await audit(conn, {
        actorType: 'staff',
        actorId: staffId,
        action: 'tree_update',
        target: `setting:${KEY}`,
        payload: {
          before: { enabled: old.enabled === true, pickup: oldPickup },
          after: { enabled: next.enabled, pickup: next.pickup },
        },
      });
    });
    await reloadSettings();
    res.json(await adminTreeView());
  }),
);
