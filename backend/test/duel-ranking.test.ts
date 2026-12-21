import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { DuelBoardResponse } from '@bcq/shared';
import { createApp } from '../src/app';
import { closePool, exec, getPool } from '../src/db';
import { clearLeaderboardCache } from '../src/modules/leaderboard';
import { insertUser, newPhone, resetClock, resetPlayerData, setBangkokTime, signUp, type Agent } from './helpers';

const app = createApp();
const DAY = '2027-01-15';
const at = (hhmm: string, date = DAY) => new Date(`${date}T${hhmm}:00+07:00`);
const user = (nickname: string) => insertUser(newPhone(), nickname);

interface MatchOpts {
  mode?: 'friend' | 'random' | 'bot';
  status?: 'finished' | 'abandoned' | 'playing';
  winner?: 'p1' | 'p2' | 'none';
  played?: boolean;
  seedlings?: boolean;
  at?: Date;
}

async function match(p1: number, p2: number | null, o: MatchOpts = {}) {
  const side = o.winner ?? 'p1';
  const ended = o.at ?? at('10:00');
  const r = await exec(
    getPool(),
    `INSERT INTO matches (match_mode, p1_user_id, p2_user_id, p1_deck, p2_deck, winner_user_id, winner_side, score, status, started_at, ended_at, created_at)
     VALUES (?, ?, ?, '[]', '[]', ?, ?, '3-0', ?, ?, ?, ?)`,
    [
      o.mode ?? 'friend',
      p1,
      p2,
      side === 'p1' ? p1 : side === 'p2' ? p2 : null,
      side,
      o.status ?? 'finished',
      ended,
      ended,
      ended,
    ],
  );
  const card = o.seedlings ? null : 1;
  const played = o.played ?? true;
  await exec(
    getPool(),
    `INSERT INTO match_turns (match_id, turn_no, p1_card, p2_card, p1_atk_final, p2_atk_final, result) VALUES (?, 1, ?, ?, 300, ?, 'p1')`,
    [r.insertId, card, played ? card : null, played ? 200 : 0],
  );
}

async function board(period?: string, agent?: Agent): Promise<DuelBoardResponse> {
  const url = `/api/leaderboard/duel${period ? `?period=${period}` : ''}`;
  const r = await (agent ? agent.get(url) : request(app).get(url));
  expect(r.status).toBe(200);
  return r.body;
}
const table = (b: DuelBoardResponse) => b.rows.map((r) => [r.rank, r.name, r.wins, r.losses]);

beforeEach(async () => {
  await resetPlayerData();
  await getPool().query('DELETE FROM seasons WHERE id > 1');
  clearLeaderboardCache();
  setBangkokTime('12:00');
});
afterEach(() => resetClock());
afterAll(async () => {
  await resetPlayerData();
  await closePool();
});

describe('GET /leaderboard/duel', () => {
  it('ranks by wins, then fewer losses, then who got there first; public', async () => {
    const [a, b, c, d] = [await user('ใบบัว'), await user('ใบเตย'), await user('ลูกหว้า'), await user('ต้นกล้า')];
    await match(a, b, { at: at('09:00') });
    await match(a, c, { at: at('09:10') });
    await match(b, c, { winner: 'p1', at: at('09:20') });
    await match(d, c, { mode: 'random', at: at('09:30') });
    await match(c, a, { winner: 'p1', at: at('09:40') });
    const all = await board('all');
    expect(table(all)).toEqual([
      [1, 'ใบบัว', 2, 1],
      [2, 'ต้นกล้า', 1, 0],
      [3, 'ใบเตย', 1, 1],
      [4, 'ลูกหว้า', 1, 3],
    ]);
    expect(all).toMatchObject({ period: 'all', season: null, total: 4, mine: null });
  });

  it('counts a win of the second player', async () => {
    const [a, b] = [await user('ใบบัว'), await user('ใบเตย')];
    await match(a, b, { winner: 'p2' });
    expect(table(await board('all'))).toEqual([[1, 'ใบเตย', 1, 0]]);
  });

  it('leaves out bots, draws, called-off matches and matches where no turn was played', async () => {
    const [a, b] = [await user('ใบบัว'), await user('ใบเตย')];
    await match(a, null, { mode: 'bot' });
    await match(a, b, { winner: 'none' });
    await match(a, b, { winner: 'none', status: 'abandoned' });
    await match(a, b, { status: 'playing' });
    await match(a, b, { played: false });
    expect((await board('all')).rows).toEqual([]);
  });

  it('a turn played with borrowed seedlings is a played turn', async () => {
    const [a, b] = [await user('ใบบัว'), await user('ใบเตย')];
    await match(a, b, { seedlings: true });
    expect(table(await board('all'))).toEqual([[1, 'ใบบัว', 1, 0]]);
  });

  it('counts at most 3 wins a Bangkok day over the same opponent, for both sides', async () => {
    const [a, b, c] = [await user('ใบบัว'), await user('ใบเตย'), await user('ลูกหว้า')];
    for (const t of ['08:00', '08:10', '08:20', '08:30', '08:40']) await match(a, b, { at: at(t) });
    await match(a, c, { at: at('08:50') });
    await match(b, a, { at: at('09:00') });
    expect(table(await board('all'))).toEqual([
      [1, 'ใบบัว', 4, 1],
      [2, 'ใบเตย', 1, 3],
    ]);
    await match(a, b, { at: at('00:05', '2027-01-14') });
    await match(a, b, { at: at('23:55', '2027-01-14') });
    clearLeaderboardCache();
    expect(table(await board('all'))[0]).toEqual([1, 'ใบบัว', 6, 1]);
  });

  it('season is the default and keeps matches that ended inside the season; all time keeps every match', async () => {
    const [a, b] = [await user('ใบบัว'), await user('ใบเตย')];
    await match(a, b);
    await match(b, a, { at: at('10:00', '2020-01-05') });
    const season = await board();
    expect(season.period).toBe('season');
    expect(season.season).toMatchObject({ id: 1, name: { th: expect.any(String) } });
    expect(table(season)).toEqual([[1, 'ใบบัว', 1, 0]]);
    expect(table(await board('all'))).toHaveLength(2);
  });

  it('leaves out reported names and deleted accounts, but their matches still count for the opponent', async () => {
    const [a, b, c] = [await user('ใบบัว'), await user('คำหยาบ'), await user('ลบแล้ว')];
    await match(a, b);
    await match(b, a);
    await match(c, a);
    await exec(getPool(), "UPDATE users SET nickname_status = 'reported' WHERE id = ?", [b]);
    await exec(getPool(), 'UPDATE users SET deleted_at = UTC_TIMESTAMP(3) WHERE id = ?', [c]);
    const all = await board('all');
    expect(table(all)).toEqual([[1, 'ใบบัว', 1, 2]]);
    expect(all.total).toBe(1);
  });

  it('my row: ranked, no wins yet, or waiting for a name check', async () => {
    const me = await signUp(app, { nickname: 'ฉันเอง' });
    const b = await user('ใบเตย');
    expect((await board('all', me.agent)).mine).toEqual({ rank: null, wins: 0, losses: 0, state: 'no_wins' });

    await match(b, me.me.id, { at: at('09:00') });
    clearLeaderboardCache();
    expect((await board('all', me.agent)).mine).toEqual({ rank: null, wins: 0, losses: 1, state: 'no_wins' });

    await match(me.me.id, b);
    clearLeaderboardCache();
    const ranked = await board('all', me.agent);
    expect(ranked.mine).toEqual({ rank: 2, wins: 1, losses: 1, state: 'ranked' });
    expect(ranked.rows.map((r) => r.is_me)).toEqual([false, true]);

    await exec(getPool(), "UPDATE users SET nickname_status = 'reported' WHERE id = ?", [me.me.id]);
    clearLeaderboardCache();
    expect((await board('all', me.agent)).mine).toEqual({ rank: null, wins: 1, losses: 1, state: 'under_review' });
  });

  it('sends the top 50 and the size of the whole board, with no personal field', async () => {
    const loser = await user('ผู้แพ้');
    for (let i = 0; i < 52; i++) await match(await user(`คน${i}`), loser);
    const all = await board('all');
    expect(all.rows).toHaveLength(50);
    expect(all.total).toBe(52);
    expect(Object.keys(all.rows[0]).sort()).toEqual(['is_me', 'losses', 'name', 'rank', 'user_id', 'wins']);
  });

  it('serves the board from memory until the cache is cleared', async () => {
    const [a, b] = [await user('ใบบัว'), await user('ใบเตย')];
    await match(a, b);
    await board('all');
    await match(b, a);
    expect((await board('all')).rows).toHaveLength(1);
    clearLeaderboardCache();
    expect((await board('all')).rows).toHaveLength(2);
  });

  it('rejects an unknown or repeated period', async () => {
    for (const qs of ['period=today', 'period=season&period=all'])
      expect((await request(app).get(`/api/leaderboard/duel?${qs}`)).status).toBe(400);
  });
});
