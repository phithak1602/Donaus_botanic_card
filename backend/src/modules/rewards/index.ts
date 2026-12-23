// GET /rewards (Rewards page: balance, reserved GP, rate, discount rules, reward items) · GET /shops (public, ShopList).
import { Router } from 'express';
import type { RewardItemView, RewardKind, RewardsResponse, ShopView } from '@bcq/shared';
import { discountOn, gpToBaht, redeemOptions } from '@bcq/shared';
import { getPool, q, tx } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah } from '../../lib/errors';
import { balance } from '../../lib/ledger';
import { now } from '../../lib/time';
import { settings } from '../../settings';
import { sessionUser } from '../users/service';
import {
  gpRate,
  historyItem,
  i18n,
  pendingFor,
  recentFor,
  redeemSettings,
  reservedGp,
  wallpapersOf,
} from '../redemptions/service';
import { treeView } from '../trees/service';

export const rewardsRouter = Router();

export interface ShopRow {
  id: number;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  shop_kind: ShopView['kind'];
  location_th?: string | null;
  location_en?: string | null;
  location_zh?: string | null;
}

/** Columns toShopView reads (SELECT ${SHOP_VIEW_COLS} FROM shops). */
export const SHOP_VIEW_COLS = 'id, name_th, name_en, name_zh, shop_kind, location_th, location_en, location_zh';

export const toShopView = (r: ShopRow): ShopView => {
  const where = i18n(r.location_th, r.location_en, r.location_zh);
  return {
    id: Number(r.id),
    name: i18n(r.name_th, r.name_en, r.name_zh),
    kind: r.shop_kind,
    location: Object.keys(where).length ? where : null,
  };
};

rewardsRouter.get(
  '/rewards',
  requirePlayer,
  ah(async (req, res) => {
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const userId = Number(u.id);
    const s = await settings();
    const at = now();
    const rules = redeemSettings(s);
    const rate = gpRate(s);
    const [bal, reserved, rewards, pending, recent, wallpapers] = await Promise.all([
      balance(db, userId),
      reservedGp(db, userId, at),
      q<{
        id: number;
        name_th: string;
        name_en: string | null;
        name_zh: string | null;
        cost_gp: number;
        stock: number | null;
        kind: RewardKind | null;
        image_url: string | null;
        owned: number;
      }>(
        db,
        `SELECT w.id, w.name_th, w.name_en, w.name_zh, w.cost_gp, w.stock, w.kind, w.image_url, o.reward_id IS NOT NULL AS owned
           FROM rewards w
           LEFT JOIN (SELECT DISTINCT reward_id, file_url FROM redemptions
                       WHERE user_id = ? AND status = 'redeemed' AND file_url IS NOT NULL) o
             ON o.reward_id = w.id AND o.file_url = w.file_url
          WHERE w.active = 1 AND w.deleted_at IS NULL AND NOT (w.kind <=> 'tree')
            AND (w.kind IS NULL OR w.kind <> 'wallpaper' OR w.file_url IS NOT NULL)
          ORDER BY w.sort_order, w.id
          LIMIT 200`,
        [userId],
      ),
      pendingFor(db, userId, at),
      recentFor(db, userId, 10),
      wallpapersOf(db, userId),
    ]);
    const available = Math.max(0, bal - reserved);
    const tree = await tx((conn) => treeView(conn, userId, s, at, available), 'READ COMMITTED');
    const items: RewardItemView[] = rewards.map((w) => {
      const stock = w.stock == null ? null : Number(w.stock);
      return {
        id: Number(w.id),
        name: i18n(w.name_th, w.name_en, w.name_zh),
        cost_gp: Number(w.cost_gp),
        stock,
        available: (stock == null || stock > 0) && Number(w.cost_gp) <= available,
        shop: null,
        image: w.image_url ?? null,
        kind: w.kind ?? null,
        owned: w.kind === 'wallpaper' && !!Number(w.owned),
      };
    });
    const out: RewardsResponse = {
      gp_balance: bal,
      reserved,
      available,
      available_baht: gpToBaht(available, rate),
      rate,
      rules: {
        min_gp: rules.min_gp,
        step_gp: rules.step_gp,
        max_percent_of_bill: rules.max_bill_pct,
        token_minutes: rules.token_minutes,
      },
      options: redeemOptions(available, rules),
      discount_on: discountOn(s),
      items,
      pending: pending.map((r) => historyItem(r, at)),
      recent: recent.map((r) => historyItem(r, at)),
      wallpapers,
      tree,
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);

rewardsRouter.get(
  '/shops',
  ah(async (_req, res) => {
    const rows = await q<ShopRow>(getPool(), `SELECT ${SHOP_VIEW_COLS} FROM shops WHERE active = 1 ORDER BY id`);
    const out: ShopView[] = rows.map(toShopView);
    res.set('Cache-Control', 'public, max-age=60');
    res.json(out);
  }),
);
