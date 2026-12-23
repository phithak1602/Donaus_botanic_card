import { Router } from 'express';
import type { RedemptionStatusCode, Settings, TreeClaimView } from '@bcq/shared';
import { treeConfigOf } from '@bcq/shared';
import { getPool, one, tx } from '../../db';
import { AppError, ah, conflict, forbidden, notFound } from '../../lib/errors';
import { limiter } from '../../lib/http';
import { balance } from '../../lib/ledger';
import { log } from '../../lib/log';
import { now } from '../../lib/time';
import { settings } from '../../settings';
import { notifyRedemption } from '../redemptions/realtime';
import { confirmRedemption, effectiveStatus } from '../redemptions/service';

export const treeClaimRouter = Router();

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const claimLimit = limiter({ windowMs: 60_000, limit: 30 });

interface ClaimRow {
  status: RedemptionStatusCode;
  created_at: Date;
  expires_at: Date;
  redeemed_at: Date | null;
  reward_name: string;
  nickname: string;
  phone: string | null;
}

const CLAIM_SQL = `SELECT r.status, r.created_at, r.expires_at, r.redeemed_at, w.name_th AS reward_name, u.nickname, u.phone
  FROM redemptions r JOIN rewards w ON w.id = r.reward_id JOIN users u ON u.id = r.user_id
  WHERE r.token = ? AND w.kind = 'tree'`;

async function openClaim(token: string): Promise<Settings> {
  if (!TOKEN.test(token)) throw notFound('REDEEM_NOT_FOUND');
  const s = await settings();
  if (!treeConfigOf(s).open_claim) throw forbidden('TREE_CLAIM_CLOSED');
  return s;
}

async function claimView(token: string, at: Date): Promise<TreeClaimView> {
  const r = await one<ClaimRow>(getPool(), CLAIM_SQL, [token]);
  if (!r) throw notFound('REDEEM_NOT_FOUND');
  const expires = new Date(r.expires_at);
  return {
    status: effectiveStatus(r, at),
    reward_name: r.reward_name,
    nickname: r.nickname,
    phone_last4: (r.phone ?? '').slice(-4),
    created_at: new Date(r.created_at).toISOString(),
    expires_at: expires.toISOString(),
    redeemed_at: r.redeemed_at == null ? null : new Date(r.redeemed_at).toISOString(),
    seconds_left: Math.max(0, Math.floor((expires.getTime() - at.getTime()) / 1000)),
  };
}

function handedView(at: Date): TreeClaimView {
  const iso = at.toISOString();
  return {
    status: 'redeemed',
    reward_name: '',
    nickname: '',
    phone_last4: '',
    created_at: iso,
    expires_at: iso,
    redeemed_at: iso,
    seconds_left: 0,
  };
}

async function afterClaim(token: string, userId: number, at: Date): Promise<TreeClaimView> {
  try {
    void notifyRedemption(token, { gp_balance: await balance(getPool(), userId) });
  } catch (err) {
    log.warn({ err, token: token.slice(0, 8) }, 'tree claim notice failed');
  }
  try {
    return await claimView(token, now());
  } catch (err) {
    log.warn({ err, token: token.slice(0, 8) }, 'tree claim view failed');
    return handedView(at);
  }
}

treeClaimRouter.get(
  '/trees/claim/:token',
  claimLimit,
  ah(async (req, res) => {
    const token = String(req.params.token);
    await openClaim(token);
    const out = await claimView(token, now());
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);

treeClaimRouter.post(
  '/trees/claim/:token',
  claimLimit,
  ah(async (req, res) => {
    const token = String(req.params.token);
    const s = await openClaim(token);
    const at = now();
    const ua = req.get('user-agent') ?? null;
    const result = await tx(
      (conn) =>
        confirmRedemption(
          conn,
          token,
          { shopId: null, staffId: null, via: 'claim', ip: req.ip ?? null, ua: ua == null ? null : ua.slice(0, 300) },
          s,
          at,
        ),
      'READ COMMITTED',
    ).catch((e: unknown) => {
      if (e instanceof AppError && e.code === 'REDEEM_EXPIRED') throw conflict('REDEEM_EXPIRED');
      throw e;
    });
    const out = await afterClaim(token, result.userId, at);
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);
