import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from '../src/app';
import { config } from '../src/config';
import { closePool, getPool, one, q } from '../src/db';
import {
  ledgerSum,
  resetClock,
  resetPlayerData,
  resetStaffData,
  setBangkokTime,
  signUp,
  staffAgent,
  type Agent,
} from './helpers';

const app = createApp();
const privateDir = () => resolve(config().PRIVATE_DIR, 'wallpapers');
const filesOf = (id: number) =>
  existsSync(privateDir()) ? readdirSync(privateDir()).filter((f) => f.startsWith(`w${id}-`)) : [];

let staff: Agent;

const picture = (w: number, h: number, colour: string) =>
  sharp({ create: { width: w, height: h, channels: 3, background: colour } });
const png = (w = 60, h = 100, colour = '#118844') => picture(w, h, colour).png().toBuffer();
const jpg = (w = 60, h = 100, colour = '#118844') => picture(w, h, colour).jpeg().toBuffer();

const newReward = async (body: Record<string, unknown> = {}) =>
  (
    await staff
      .post('/api/admin/rewards')
      .send({ name_th: 'ทดสอบ วอลเปเปอร์', cost_gp: 400, kind: 'wallpaper', ...body })
      .expect(201)
  ).body as { id: number; active: boolean; has_file: boolean; image: string | null };

const sendFile = async (id: number, data?: Buffer, name = 'a.png') =>
  staff.post(`/api/admin/rewards/${id}/file`).attach('file', data ?? (await png()), name);

async function openWallpaper(body: Record<string, unknown> = {}, data?: Buffer) {
  const { id } = await newReward(body);
  expect((await sendFile(id, data)).status).toBe(200);
  await staff.patch(`/api/admin/rewards/${id}`).send({ active: true }).expect(200);
  return id;
}

async function playerWith(gp: number) {
  const p = await signUp(app);
  if (gp)
    await getPool().query(
      "INSERT INTO gp_ledger (user_id, delta, reason, note) VALUES (?, ?, 'staff_adjust', 'test')",
      [p.me.id, gp],
    );
  return p;
}

const redeem = (agent: Agent, reward_id: number, extra: Record<string, unknown> = {}) =>
  agent.post('/api/redemptions/wallpaper').send({ reward_id, ...extra });
const download = (agent: Agent, id: number) =>
  agent
    .get(`/api/redemptions/${id}/file`)
    .buffer(true)
    .parse((res, done) => {
      const parts: Buffer[] = [];
      res.on('data', (c: Buffer) => parts.push(c));
      res.on('end', () => done(null, Buffer.concat(parts)));
    });
const listed = async (agent: Agent, id: number) =>
  (await agent.get('/api/rewards').expect(200)).body.items.find((w: { id: number }) => w.id === id);
const colourAt = async (data: Buffer) => [
  ...(await sharp(data).extract({ left: 5, top: 5, width: 1, height: 1 }).raw().toBuffer()),
];

async function cleanup() {
  await resetPlayerData();
  await getPool().query("DELETE FROM rewards WHERE LEFT(name_th, 5) = 'ทดสอบ'");
}

beforeAll(async () => {
  await resetStaffData();
  await cleanup();
  staff = await staffAgent(app, 'test_wall_staff', 'staff');
});
beforeEach(() => setBangkokTime('10:00'));
afterEach(() => resetClock());
afterAll(async () => {
  await cleanup();
  await resetStaffData();
  await closePool();
  rmSync(resolve(config().PRIVATE_DIR), { recursive: true, force: true });
  rmSync(resolve(config().UPLOAD_DIR, 'rewards'), { recursive: true, force: true });
});

describe('a wallpaper reward without a file', () => {
  it('starts switched off, cannot be switched on and is not shown to players', async () => {
    const w = await newReward();
    expect(w).toMatchObject({ active: false, has_file: false });
    const on = await staff.patch(`/api/admin/rewards/${w.id}`).send({ active: true });
    expect([on.status, on.body.error.code]).toEqual([409, 'REWARD_FILE_MISSING']);
    const born = await staff
      .post('/api/admin/rewards')
      .send({ name_th: 'ทดสอบ เปิดเลย', cost_gp: 1, kind: 'wallpaper', active: true });
    expect([born.status, born.body.error.code]).toEqual([409, 'REWARD_FILE_MISSING']);
  });

  it('that was on before files existed is hidden, cannot be redeemed and can still be edited', async () => {
    const w = await newReward();
    await getPool().query('UPDATE rewards SET active = 1 WHERE id = ?', [w.id]);
    const p = await playerWith(1000);
    expect(await listed(p.agent, w.id)).toBeUndefined();
    expect((await redeem(p.agent, w.id).expect(404)).body.error.code).toBe('REWARD_NOT_FOUND');
    await staff.patch(`/api/admin/rewards/${w.id}`).send({ cost_gp: 300 }).expect(200);
    expect((await sendFile(w.id)).status).toBe(200);
    expect(await listed(p.agent, w.id)).toMatchObject({ kind: 'wallpaper', available: true, owned: false });
  });

  it('is what an open reward would become when its kind changes, so that is refused', async () => {
    const drink = await newReward({ kind: 'drink' });
    expect(drink.active).toBe(true);
    const r = await staff.patch(`/api/admin/rewards/${drink.id}`).send({ kind: 'wallpaper' });
    expect([r.status, r.body.error.code]).toEqual([409, 'REWARD_FILE_MISSING']);
    const up = await sendFile(drink.id);
    expect(up.body).toMatchObject({ kind: 'wallpaper', has_file: true, active: true });
  });
});

describe('the wallpaper file', () => {
  it('is kept privately, gives the reward its tile picture and never leaves a path in the answer', async () => {
    const { id } = await newReward();
    const r = await sendFile(id, await jpg(), 'b.jpg');
    expect(r.body).toMatchObject({ has_file: true, kind: 'wallpaper' });
    expect(r.body.image).toMatch(/\/rewards\/r\d+-[a-f0-9]+\.webp$/);
    const [name] = filesOf(id);
    expect(name).toMatch(/^w\d+-[a-f0-9]{32}\.jpg$/);
    for (const text of [JSON.stringify(r.body), JSON.stringify((await staff.get('/api/admin/rewards')).body)])
      expect(text).not.toContain(name);
    for (const url of [`/uploads/${name}`, `/uploads/wallpapers/${name}`, `/uploads/rewards/${name}`])
      await request(app).get(url).expect(404);
    const audit = await one<{ payload: unknown }>(
      getPool(),
      "SELECT payload FROM audit_log WHERE action = 'reward_file' AND target = ?",
      [`reward:${id}`],
    );
    expect(audit).toBeTruthy();
    expect(JSON.stringify(audit)).not.toContain(name);
  });

  it('loses the place and camera data a photo carries', async () => {
    const photo = await picture(60, 100, '#224466')
      .jpeg()
      .withExif({ IFD0: { Copyright: 'secret-place' } })
      .toBuffer();
    expect(photo.includes('secret-place')).toBe(true);
    const id = await openWallpaper({}, photo);
    const p = await playerWith(400);
    const got = await redeem(p.agent, id).expect(201);
    expect((await download(p.agent, got.body.id)).body.includes('secret-place')).toBe(false);
  });

  it('must be a real PNG or JPG in portrait, at most 5 MB', async () => {
    const { id } = await newReward();
    const code = async (data: Buffer, name = 'a.png') => {
      const r = await sendFile(id, data, name);
      return [r.status, r.body.error?.code];
    };
    expect(await code(await png(100, 60))).toEqual([400, 'IMAGE_NOT_PORTRAIT']);
    expect(await code(await png(80, 80))).toEqual([400, 'IMAGE_NOT_PORTRAIT']);
    expect(await code(await picture(60, 100, '#fff').webp().toBuffer())).toEqual([400, 'IMAGE_INVALID']);
    expect(await code(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toEqual([400, 'IMAGE_INVALID']);
    expect(await code((await png()).subarray(0, 60))).toEqual([400, 'IMAGE_INVALID']);
    expect(await code(Buffer.concat([await png(), Buffer.alloc(5 * 1024 * 1024)]))).toEqual([413, 'TOO_LARGE']);
    expect(await code(await png(6000, 9000))).toEqual([400, 'IMAGE_TOO_DETAILED']);
    expect((await staff.post(`/api/admin/rewards/${id}/file`).send({})).body.error.code).toBe('IMAGE_INVALID');
    expect((await sendFile(999999)).body.error.code).toBe('REWARD_NOT_FOUND');
    expect(filesOf(id)).toEqual([]);
  });

  it('a phone photo that is stored lying down but shown upright counts as portrait', async () => {
    const { id } = await newReward();
    const lying = await picture(100, 60, '#335577').withMetadata({ orientation: 6 }).jpeg().toBuffer();
    expect((await sendFile(id, lying, 'p.jpg')).status).toBe(200);
  });

  it('is removed when it is replaced before anybody redeemed it', async () => {
    const { id } = await newReward();
    await sendFile(id);
    const [first] = filesOf(id);
    await sendFile(id, await png(60, 100, '#000000'));
    expect(filesOf(id)).toHaveLength(1);
    expect(filesOf(id)).not.toContain(first);
  });
});

describe('POST /redemptions/wallpaper', () => {
  it('takes the GP at once and the owner can download again and again', async () => {
    const id = await openWallpaper({ name_en: 'Greenhouse' }, await png(60, 100, '#ff0000'));
    const p = await playerWith(1000);
    const r = await redeem(p.agent, id, { cost_gp: 400 }).expect(201);
    expect(r.body).toMatchObject({ reward_id: id, gp: 400, gp_balance: 600, name: { en: 'Greenhouse' } });
    expect(Object.keys(r.body).sort()).toEqual(['gp', 'gp_balance', 'id', 'image', 'name', 'redeemed_at', 'reward_id']);
    expect(await ledgerSum(p.me.id)).toBe(600);
    const led = await one(
      getPool(),
      "SELECT delta, ref_type, ref_id FROM gp_ledger WHERE user_id = ? AND reason = 'redeem'",
      [p.me.id],
    );
    expect(led).toEqual({ delta: -400, ref_type: 'redemption', ref_id: r.body.id });

    for (let n = 0; n < 2; n++) {
      const f = await download(p.agent, r.body.id).expect(200);
      expect(f.headers['content-type']).toBe('image/png');
      expect(f.headers['content-disposition']).toBe(`attachment; filename="botanic-wallpaper-${r.body.id}.png"`);
      expect(f.headers['x-content-type-options']).toBe('nosniff');
      expect(f.headers['cache-control']).toBe('private, no-cache');
      expect(await colourAt(f.body)).toEqual([255, 0, 0]);
    }
    expect(await ledgerSum(p.me.id)).toBe(600);

    const page = (await p.agent.get('/api/rewards').expect(200)).body;
    expect(page.wallpapers).toEqual([
      {
        id: r.body.id,
        reward_id: id,
        name: { th: 'ทดสอบ วอลเปเปอร์', en: 'Greenhouse' },
        image: r.body.image,
        redeemed_at: r.body.redeemed_at,
      },
    ]);
    expect(page.items.find((w: { id: number }) => w.id === id)).toMatchObject({ owned: true });
    expect(page.pending).toEqual([]);
    expect(JSON.stringify(page)).not.toContain(filesOf(id)[0]);
  });

  it('a file belongs to its owner: another player gets 404, a guest 401', async () => {
    const id = await openWallpaper();
    const p = await playerWith(400);
    const other = await playerWith(400);
    const { body } = await redeem(p.agent, id).expect(201);
    expect((await other.agent.get(`/api/redemptions/${body.id}/file`).expect(404)).body.error.code).toBe(
      'REDEEM_NOT_FOUND',
    );
    await request(app).get(`/api/redemptions/${body.id}/file`).expect(401);
    await staff.get(`/api/redemptions/${body.id}/file`).expect(401);
    await p.agent.get('/api/redemptions/999999/file').expect(404);
    await p.agent.get('/api/redemptions/..%2F..%2Fetc/file').expect(400);
  });

  it('a file missing on disk answers a plain error, not a broken picture', async () => {
    const id = await openWallpaper();
    const p = await playerWith(1000);
    const bought = (await redeem(p.agent, id).expect(201)).body;
    for (const f of filesOf(id)) rmSync(resolve(privateDir(), f));
    const r = await p.agent.get(`/api/redemptions/${bought.id}/file`);
    expect([r.status, r.type, r.body.error?.code]).toEqual([404, 'application/json', 'WALLPAPER_FILE_MISSING']);
  });

  it('two quick taps, or two devices, pay once and get the same picture', async () => {
    const id = await openWallpaper({ stock: 5 });
    const p = await playerWith(1000);
    const taps = await Promise.all([1, 2, 3, 4].map(() => redeem(p.agent, id)));
    expect(taps.map((r) => r.status).every((s) => s === 200 || s === 201)).toBe(true);
    expect(new Set(taps.map((r) => r.body.id)).size).toBe(1);
    expect(await ledgerSum(p.me.id)).toBe(600);
    expect(await one(getPool(), 'SELECT stock FROM rewards WHERE id = ?', [id])).toEqual({ stock: 4 });
  });

  it('the last one goes to one of two players and the stock stops at 0', async () => {
    const id = await openWallpaper({ stock: 1 });
    const two = [await playerWith(400), await playerWith(400)];
    const r = await Promise.all(two.map((p) => redeem(p.agent, id)));
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    expect(r.find((x) => x.status === 409)!.body.error.code).toBe('REWARD_OUT_OF_STOCK');
    expect(await one(getPool(), 'SELECT stock FROM rewards WHERE id = ?', [id])).toEqual({ stock: 0 });
    expect((await ledgerSum(two[0].me.id)) + (await ledgerSum(two[1].me.id))).toBe(400);
  });

  it('two wallpapers at the same moment with GP for one: one is refused and GP never goes below 0', async () => {
    const [a, b] = [await openWallpaper(), await openWallpaper()];
    const p = await playerWith(500);
    const r = await Promise.all([redeem(p.agent, a), redeem(p.agent, b)]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    expect(r.find((x) => x.status === 409)!.body.error.code).toBe('GP_NOT_ENOUGH');
    expect(await ledgerSum(p.me.id)).toBe(100);
  });

  it('GP held by an unused QR cannot pay for a wallpaper', async () => {
    const id = await openWallpaper();
    const p = await playerWith(800);
    await p.agent.post('/api/redemptions').send({ kind: 'discount', gp: 500 }).expect(201);
    expect((await redeem(p.agent, id).expect(409)).body.error.code).toBe('GP_NOT_ENOUGH');
    expect(await ledgerSum(p.me.id)).toBe(800);
  });

  it('refuses when staff changed the price after the player saw it', async () => {
    const id = await openWallpaper();
    const p = await playerWith(1000);
    await staff.patch(`/api/admin/rewards/${id}`).send({ cost_gp: 900 }).expect(200);
    expect((await redeem(p.agent, id, { cost_gp: 400 }).expect(409)).body.error.code).toBe('REWARD_CHANGED');
    expect(await ledgerSum(p.me.id)).toBe(1000);
  });

  it('only sells open wallpapers, and a wallpaper never becomes a shop QR', async () => {
    const id = await openWallpaper();
    const drink = await newReward({ kind: 'drink' });
    const p = await playerWith(1000);
    expect((await redeem(p.agent, drink.id).expect(404)).body.error.code).toBe('REWARD_NOT_FOUND');
    expect(
      (await p.agent.post('/api/redemptions').send({ kind: 'item', reward_id: id }).expect(404)).body.error.code,
    ).toBe('REWARD_NOT_FOUND');
    await staff.patch(`/api/admin/rewards/${id}`).send({ active: false }).expect(200);
    await redeem(p.agent, id).expect(404);
    await redeem(p.agent, 0).expect(400);
    await request(app).post('/api/redemptions/wallpaper').send({ reward_id: id }).expect(401);
    expect(await ledgerSum(p.me.id)).toBe(1000);
  });
});

describe('after staff change or delete a wallpaper', () => {
  it('earlier players keep their picture, new players get the new one and an owner may buy the new one', async () => {
    const id = await openWallpaper({}, await png(60, 100, '#ff0000'));
    const early = await playerWith(1000);
    const first = (await redeem(early.agent, id).expect(201)).body;
    expect((await sendFile(id, await png(60, 100, '#0000ff'))).status).toBe(200);
    const late = await playerWith(400);
    const second = (await redeem(late.agent, id).expect(201)).body;

    expect(await colourAt((await download(early.agent, first.id).expect(200)).body)).toEqual([255, 0, 0]);
    expect(await colourAt((await download(late.agent, second.id).expect(200)).body)).toEqual([0, 0, 255]);
    expect(await listed(early.agent, id)).toMatchObject({ owned: false });
    const mine = (await early.agent.get('/api/rewards')).body.wallpapers;
    expect(mine).toMatchObject([{ id: first.id, image: null }]);
    const again = (await redeem(early.agent, id).expect(201)).body;
    expect(again.id).not.toBe(first.id);
    expect(await ledgerSum(early.me.id)).toBe(200);
  });

  it('deleting hides it from staff and players for good, and the owner can still download', async () => {
    const id = await openWallpaper();
    const p = await playerWith(400);
    const { body } = await redeem(p.agent, id).expect(201);
    await staff.delete(`/api/admin/rewards/${id}`).expect(200);
    expect((await staff.get('/api/admin/rewards')).body.some((w: { id: number }) => w.id === id)).toBe(false);
    expect(await listed(p.agent, id)).toBeUndefined();
    await download(p.agent, body.id).expect(200);
    expect((await p.agent.get('/api/rewards')).body.wallpapers).toMatchObject([{ id: body.id }]);
    for (const call of [
      staff.patch(`/api/admin/rewards/${id}`).send({ active: true }),
      staff.delete(`/api/admin/rewards/${id}`),
      staff.delete(`/api/admin/rewards/${id}/image`),
      sendFile(id),
    ])
      expect((await call).status).toBe(404);
    const [log] = await q<{ actor_type: string }>(
      getPool(),
      "SELECT actor_type FROM audit_log WHERE action = 'reward_delete' AND target = ?",
      [`reward:${id}`],
    );
    expect(log.actor_type).toBe('staff');
  });

  it('deleting one nobody redeemed removes its file, and a deleted drink cannot be redeemed', async () => {
    const id = await openWallpaper();
    expect(filesOf(id)).toHaveLength(1);
    await staff.delete(`/api/admin/rewards/${id}`).expect(200);
    expect(filesOf(id)).toEqual([]);

    const drink = await newReward({ kind: 'drink', cost_gp: 10 });
    const p = await playerWith(100);
    await staff.delete(`/api/admin/rewards/${drink.id}`).expect(200);
    await p.agent.post('/api/redemptions').send({ kind: 'item', reward_id: drink.id }).expect(404);
  });
});
