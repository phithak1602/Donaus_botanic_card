import type { Mode, OrderKind, OrderStatus, OrderView, PayMethod } from '@bcq/shared';
import { json, one, type Db } from '../../db';

export interface OrderRow {
  id: number;
  order_code: string;
  buyer_user_id: number;
  kind: OrderKind;
  age_price: 'adult' | 'child' | 'group';
  play_mode: Mode;
  seats: number;
  price_each: number;
  amount: number;
  method: PayMethod;
  gateway_ref: string | null;
  status: OrderStatus;
  invoice: unknown;
  paid_at: Date | null;
  created_at: Date;
}

/**
 * orders.invoice JSON: { group_name } for team/school orders (the name typed on Register, used when the
 * group is created at payment) plus { org, tax_id, email, due_date } for school invoices.
 */
export interface OrderExtra {
  group_name?: string;
  org?: string;
  tax_id?: string;
  email?: string;
  due_date?: string;
}
export const orderExtra = (o: Pick<OrderRow, 'invoice'>): OrderExtra => json<OrderExtra | null>(o.invoice, null) ?? {};

export async function orderById(db: Db, id: number, forUpdate = false): Promise<OrderRow | null> {
  return one<OrderRow>(db, `SELECT * FROM orders WHERE id = ?${forUpdate ? ' FOR UPDATE' : ''}`, [id]);
}

export async function orderByCode(db: Db, code: string): Promise<OrderRow | null> {
  return one<OrderRow>(db, 'SELECT * FROM orders WHERE order_code = ?', [code]);
}

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

export async function toOrderView(db: Db, o: OrderRow): Promise<OrderView> {
  const g = await one<{ id: number; join_code: string; group_name: string; expires_at: Date }>(
    db,
    'SELECT id, join_code, group_name, expires_at FROM player_groups WHERE order_id = ? ORDER BY id LIMIT 1',
    [o.id],
  );
  const run = await one<{ id: number }>(db, 'SELECT id FROM runs WHERE order_id = ? AND user_id = ? ORDER BY id LIMIT 1', [
    o.id,
    o.buyer_user_id,
  ]);
  return {
    id: Number(o.id),
    order_code: o.order_code,
    kind: o.kind,
    mode: o.play_mode,
    seats: Number(o.seats),
    price_each: Number(o.price_each),
    amount: Number(o.amount),
    method: o.method,
    status: o.status,
    created_at: iso(o.created_at)!,
    paid_at: iso(o.paid_at),
    group: g ? { id: Number(g.id), join_code: g.join_code, name: g.group_name, expires_at: iso(g.expires_at)! } : null,
    run_id: run ? Number(run.id) : null,
  };
}
