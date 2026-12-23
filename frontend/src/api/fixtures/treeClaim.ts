import type { TreeClaimView } from '@bcq/shared';
import { ApiError } from '../client';
import type { FixtureRoute } from './index';

const made = new Date(Date.now() - 4 * 60_000);
const issued = (): TreeClaimView => ({
  status: 'issued',
  reward_name: 'ต้นไม้ 1 ต้น',
  nickname: 'นักสำรวจใบไม้',
  phone_last4: '1234',
  created_at: made.toISOString(),
  expires_at: new Date(made.getTime() + 15 * 60_000).toISOString(),
  redeemed_at: null,
  seconds_left: 11 * 60,
});

const used = new Set<string>();

export const routes: FixtureRoute[] = [
  [
    'GET',
    '/trees/claim/:token',
    ({ token }) => {
      if (token.startsWith('missing')) throw new ApiError('REDEEM_NOT_FOUND', 404);
      if (token.startsWith('closed')) throw new ApiError('TREE_CLAIM_CLOSED', 403);
      if (used.has(token)) return { ...issued(), status: 'redeemed', redeemed_at: new Date().toISOString() };
      return issued();
    },
  ],
  [
    'POST',
    '/trees/claim/:token',
    ({ token }) => {
      if (used.has(token)) throw new ApiError('REDEEM_USED', 409);
      used.add(token);
      return { ...issued(), status: 'redeemed', redeemed_at: new Date().toISOString() };
    },
  ],
];
