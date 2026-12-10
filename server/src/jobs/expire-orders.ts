// Every minute: orders still pending after their checkout can no longer be paid → failed (DECISIONS "order ค้าง pending").
//   PromptPay: older than settings.payment.promptpay_qr_minutes (the QR the Payment page counts down)
//   card     : older than settings.payment.card_pending_minutes (the gateway page was left open)
// Invoices are never pending (they are 'invoiced' from the start). Finance reports never count pending or failed
// orders as sales; a gateway "paid" that arrives later still fulfils a failed order (orders/fulfil.ts).
import { exec, getPool, q } from '../db';
import { audit } from '../lib/audit';
import { now } from '../lib/time';
import { paymentCfg } from '../modules/admin-finance/service';
import { settings } from '../settings';

export async function expireOrdersJob(at = now()): Promise<number> {
  const db = getPool();
  const cfg = paymentCfg(await settings());
  const ppBefore = new Date(at.getTime() - cfg.promptpay_qr_minutes * 60_000);
  const cardBefore = new Date(at.getTime() - cfg.card_pending_minutes * 60_000);
  const due = await q<{ id: number; order_code: string }>(
    db,
    `SELECT id, order_code FROM orders
      WHERE status = 'pending' AND ((method = 'promptpay' AND created_at < ?) OR (method = 'card' AND created_at < ?))
      ORDER BY id LIMIT 500`,
    [ppBefore, cardBefore],
  );
  if (!due.length) return 0;
  const ids = due.map((d) => Number(d.id));
  // the status condition again: a webhook that paid one meanwhile wins
  const r = await exec(db, "UPDATE orders SET status = 'failed' WHERE id IN (?) AND status = 'pending'", [ids]);
  if (r.affectedRows) {
    await exec(
      db,
      `INSERT INTO payment_events (order_id, provider, event_type, payload, received_at)
       SELECT id, 'system', 'checkout_expired', JSON_OBJECT('method', method), ? FROM orders WHERE id IN (?) AND status = 'failed'`,
      [at, ids],
    );
    await audit(db, { actorType: 'system', action: 'orders_expired', target: 'orders', payload: { count: r.affectedRows, orders: due.map((d) => d.order_code).slice(0, 50) } });
  }
  return r.affectedRows;
}
