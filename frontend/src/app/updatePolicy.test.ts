import { describe, expect, it } from 'vitest';
import { UPDATE_CHECK_MS, dueForCheck, safeToReload } from './updatePolicy';

describe('when a new version may load by itself', () => {
  it('loads on pages where nothing is in progress', () => {
    for (const p of ['/', '/map', '/map/', '/me', '/cards', '/rewards', '/leaderboard', '/duel', '/start/mode'])
      expect(safeToReload(p)).toBe(true);
  });

  it('waits for a tap during a game, a scan, a payment, a duel or a shop redemption', () => {
    for (const p of [
      '/station/3',
      '/scan',
      '/start/pay',
      '/duel/room',
      '/rewards/redeem',
      '/run/complete',
      '/permissions',
    ])
      expect(safeToReload(p)).toBe(false);
  });
});

describe('checking the server for a new version', () => {
  it('asks again only after half an hour back in the app', () => {
    expect(dueForCheck(UPDATE_CHECK_MS, 0)).toBe(true);
    expect(dueForCheck(UPDATE_CHECK_MS - 1, 0)).toBe(false);
  });
});
