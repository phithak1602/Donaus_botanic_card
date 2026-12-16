// The player's own area: GET /me/runs (RunHistory), GET /me/stats (Profile, RunHistory header),
// GET /me/runs/:id/receipt.pdf (receipt of the player's own paid order) and the public GET /legal/:doc.
// GET/PATCH/DELETE /me stay in the users module.
import { Router } from 'express';
import { z } from 'zod';
import { LEGAL_DOCS, type LegalDoc, type MyRunsResponse, type MyStats } from '@bcq/shared';
import { getPool, one, tx } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah, bad, notFound } from '../../lib/errors';
import { idParam, langOf, parse } from '../../lib/http';
import { now } from '../../lib/time';
import { settings, tz } from '../../settings';
import { orderExtra, type OrderRow } from '../orders/service';
import { expireRuns } from '../runs/service';
import { sessionUser } from '../users/service';
import { PIN_RE, assertStrongPin, checkPin, getPinRow, setPinHash, throwPinFailure } from '../auth/pin';
import { legalDoc, receiptSetting } from './legal';
import { receiptPdf, type ReceiptData } from './receipt';
import { hasReceipt, myRuns, myStats } from './service';

export const meRouter = Router();

meRouter.post(
  '/me/pin',
  requirePlayer,
  ah(async (req, res) => {
    const pin = z.string().trim().regex(PIN_RE);
    const body = parse(z.object({ current_pin: pin.optional(), pin }), req.body);
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    assertStrongPin(body.pin);
    const at = now();
    const row = await getPinRow(db, u.phone);
    if (row) {
      if (!body.current_pin) throw bad('PIN_INVALID');
      const current = body.current_pin;
      const c = await tx((conn) => checkPin(conn, u.phone, current, at, (req.ip ?? '').slice(0, 45), true));
      if (c.result !== 'ok' && c.result !== 'temp') throwPinFailure(c);
    }
    await setPinHash(db, u.phone, body.pin, at);
    res.status(204).end();
  }),
);

meRouter.get(
  '/me/runs',
  requirePlayer,
  ah(async (req, res) => {
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    await expireRuns(db, now(), Number(u.id)); // status shown exact (as /me/run/current)
    const body: MyRunsResponse = { items: await myRuns(db, Number(u.id)) };
    res.json(body);
  }),
);

meRouter.get(
  '/me/stats',
  requirePlayer,
  ah(async (req, res) => {
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const body: MyStats = await myStats(db, Number(u.id), now());
    res.json(body);
  }),
);

meRouter.get(
  '/me/runs/:id/receipt.pdf',
  requirePlayer,
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    // the run must be the player's own and its order bought (and paid) by the player: joiners get no receipt
    const o = await one<ReceiptData['order'] & { group_name: string | null }>(
      db,
      `SELECT o.*, g.group_name FROM runs r
         JOIN orders o ON o.id = r.order_id
         LEFT JOIN player_groups g ON g.order_id = o.id
        WHERE r.id = ? AND r.user_id = ? AND o.buyer_user_id = ?
        LIMIT 1`,
      [id, u.id, u.id],
    );
    if (!o || !hasReceipt(o)) throw notFound('RECEIPT_NOT_FOUND');
    const s = await settings();
    const pdf = receiptPdf({
      order: o,
      extra: orderExtra(o as OrderRow),
      buyerNickname: u.nickname,
      groupName: o.group_name,
      issuer: receiptSetting(s),
      tz: tz(s),
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="receipt-${o.order_code.replace(/[^A-Za-z0-9-]/g, '')}.pdf"`,
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(pdf);
  }),
);

const docParam = z.object({ doc: z.enum(LEGAL_DOCS as ['terms', 'privacy']) });

meRouter.get(
  '/legal/:doc',
  ah(async (req, res) => {
    const doc = docParam.safeParse(req.params);
    if (!doc.success) throw notFound('LEGAL_DOC_NOT_FOUND');
    const body: LegalDoc = legalDoc(await settings(), doc.data.doc, langOf(req));
    res.json(body);
  }),
);
