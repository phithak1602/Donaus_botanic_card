// Order fulfilment, one transaction: order → paid/invoiced, the buyer's run, and for team/school the
// group (join code, seats, expires at park close) with the buyer as host member. Idempotent.
import type { PoolConnection } from 'mysql2/promise';
import type { OrderStatus } from '@bcq/shared';
import { exec, one, tx } from '../../db';
import { isDuplicateKey, randomCode } from '../../lib/codes';
import { closeOfToday, now, today } from '../../lib/time';
import { settings } from '../../settings';
import { createRun, seasonFor } from '../runs/service';
import { orderById, orderExtra, type OrderRow } from './service';

export type FulfilOutcome = 'paid' | 'failed' | 'invoiced';
export const JOIN_CODE_LENGTH = 6;

export interface FulfilResult {
  changed: boolean;
  status: OrderStatus;
}

/** Season of a paid order's run: as for a new sale, else the newest season (money taken: never lose the run). */
async function seasonForPaid(conn: PoolConnection, at: Date): Promise<number> {
  const s = await seasonFor(conn, at);
  if (s != null) return s;
  const r = await one<{ id: number }>(conn, "SELECT id FROM seasons ORDER BY (status = 'live') DESC, starts_at DESC LIMIT 1");
  if (!r) throw new Error('no season row: import database/seed.sql');
  return Number(r.id);
}

async function insertGroup(conn: PoolConnection, o: OrderRow, name: string, expiresAt: Date, at: Date): Promise<number> {
  for (let i = 0; i < 20; i++) {
    try {
      const r = await exec(
        conn,
        `INSERT INTO player_groups (order_id, kind, group_name, school_name, owner_user_id, seats, join_code, play_mode, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [o.id, o.kind, name, o.kind === 'school' ? name : null, o.buyer_user_id, o.seats, randomCode(JOIN_CODE_LENGTH), o.play_mode, expiresAt, at],
      );
      return r.insertId;
    } catch (e) {
      if (!isDuplicateKey(e)) throw e;
    }
  }
  throw new Error('could not find a free group join code');
}

export async function fulfilOrder(orderId: number, outcome: FulfilOutcome, opts: { gatewayRef?: string | null } = {}): Promise<FulfilResult> {
  const s = await settings();
  return tx(async (conn) => {
    const o = await orderById(conn, orderId, true);
    if (!o) throw new Error(`order ${orderId} not found`);
    const at = now();

    if (outcome === 'failed') {
      if (o.status !== 'pending') return { changed: false, status: o.status };
      await exec(conn, "UPDATE orders SET status = 'failed', gateway_ref = COALESCE(?, gateway_ref) WHERE id = ?", [opts.gatewayRef ?? null, o.id]);
      return { changed: true, status: 'failed' };
    }
    // paid: from pending, or from failed when the gateway confirms money after all; invoiced: only from pending
    const from: OrderStatus[] = outcome === 'paid' ? ['pending', 'failed'] : ['pending'];
    if (!from.includes(o.status)) return { changed: false, status: o.status };

    const seasonId = await seasonForPaid(conn, at);
    const validUntil = closeOfToday(s, at);
    const playDate = today(s, at);

    let groupId: number | null = null;
    if (o.kind !== 'solo') {
      const buyer = await one<{ nickname: string }>(conn, 'SELECT nickname FROM users WHERE id = ?', [o.buyer_user_id]);
      const name = orderExtra(o).group_name || `ทีมของ ${buyer?.nickname ?? ''}`.trim();
      groupId = await insertGroup(conn, o, name.slice(0, 100), validUntil, at);
    }
    const runId = await createRun(conn, {
      userId: Number(o.buyer_user_id),
      orderId: Number(o.id),
      groupId,
      seasonId,
      mode: o.play_mode,
      playDate,
      validUntil,
      startedAt: at,
    });
    if (groupId != null) {
      // the host takes one seat and plays by default
      await exec(conn, 'INSERT INTO group_members (group_id, user_id, run_id, is_host, plays, joined_at) VALUES (?, ?, ?, 1, 1, ?)', [
        groupId,
        o.buyer_user_id,
        runId,
        at,
      ]);
    }
    if (outcome === 'paid') {
      await exec(conn, "UPDATE orders SET status = 'paid', paid_at = ?, gateway_ref = COALESCE(?, gateway_ref) WHERE id = ?", [
        at,
        opts.gatewayRef ?? null,
        o.id,
      ]);
    } else {
      await exec(conn, "UPDATE orders SET status = 'invoiced' WHERE id = ?", [o.id]);
      await exec(conn, 'INSERT INTO payment_events (order_id, provider, event_type, payload, received_at) VALUES (?, ?, ?, ?, ?)', [
        o.id,
        'invoice',
        'invoiced',
        JSON.stringify({ due_date: orderExtra(o).due_date ?? null }),
        at,
      ]);
    }
    return { changed: true, status: outcome };
  });
}
