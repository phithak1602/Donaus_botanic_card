// Phase 4 acceptance (docs/12 ระยะ 4): a player completes all 10 stations in each of the 3 modes against the REAL
// API + MySQL, and the run-end rules are checked (docs/04 §3–§6):
//   · all 10 stations completable in every mode; run_just_completed on the 10th station; /me/run/current 10/10
//   · every camera game falls back: the context refuses the camera (getUserMedia → NotAllowedError, as a "Block"
//     answer to the permission prompt) → station 10 (butterfly_ar) switches to FallbackNotice by itself and fb_frog is
//     played to the end through the UI (is_fallback stored); station 8 (rainforest_ar) switches the same way (easy) and
//     its fb_rainforest result is accepted with is_fallback (API)
//   · bonuses from settings.gp_sources: complete 10 (+200), step 10 everywhere (+300; NOT paid while one station is
//     at step 9, paid by the replay that lifts it to 10), all 25 species (+100 once, with the secret card)
//   · replays: every replay pays its own full GP, a worse one never downgrades the card; 3 plays a day
//   · GP: summary total == SUM(gp_ledger) == balance == the rules oracle (04 §5)
//   · RunComplete renders the run (score, bonuses, today's rank shown unless a result waits for review)
// One station per mode goes through the whole UI (Scanner → typed QR → Station → GameIntro → GamePlay → Result →
// RunComplete): station 5 pipes, solved from the DOM (tile kind from the image, rotation from its transform), as the
// 10th station. The other stations are sent through the API with the raw result each game's onEnd reports.
import { createHmac } from 'node:crypto';
import { expect, type APIRequestContext, type Browser, type Page, type TestInfo } from '@playwright/test';
import type { GameId, Mode, RawResult, Settings } from '../../shared/src/types';
import { atkFor } from '../../shared/src/rules/atk';
import { exploreGp, playGp } from '../../shared/src/rules/gp';
import { computeStep } from '../../shared/src/rules/steps/index';
import {
  E,
  N,
  S,
  W,
  dstCol,
  flow,
  openings,
  srcCol,
  type Kind,
  type Puzzle,
  type Tile,
} from '../../frontend/src/games/pipes/logic';
import { CATCH } from '../../frontend/src/games/fb_frog/logic';
import { db, resetPlayers } from './db';
import { apiPlayer, guard, newPhone, test, texts } from './helpers';

const t = texts('th');
const thNum = (n: number) => new Intl.NumberFormat('th-TH').format(n);

// ── settings, stations, content (read from the e2e database: nothing business-like is hard-coded) ─────────────
let S_: Settings;
let stations: { id: number; game_type: GameId; fallback_game: GameId; qr_secret: string }[] = [];
let signPlants: number[] = [];
let spots: { id: number; code: string; lat: number | null; lng: number | null }[] = [];
const SPOT_COORDS = (i: number) => ({ lat: 18.8889 + i * 0.002, lng: 98.8616 + i * 0.002 });

test.beforeAll(async () => {
  const [rows] = await db().query<any[]>('SELECT setting_key, setting_value FROM settings');
  const s: Record<string, unknown> = {};
  // mysql2 already parses JSON columns (a JSON string value comes back as a plain string)
  const parse = (v: unknown) => {
    if (typeof v !== 'string') return v;
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  };
  for (const r of rows) s[r.setting_key] = parse(r.setting_value);
  S_ = s as unknown as Settings;
  const [st] = await db().query<any[]>('SELECT id, game_type, fallback_game, qr_secret FROM stations ORDER BY id');
  stations = st.map((r) => ({ ...r, id: Number(r.id) }));
  // plant signs that give a card (knowledge 9 + heritage 3, 04 §3): templates of the season with no station
  const [sg] = await db().query<any[]>(
    `SELECT t.plant_id FROM card_templates t JOIN seasons se ON se.id = t.season_id
      WHERE t.kind IN ('knowledge','heritage') AND t.station_id IS NULL ORDER BY t.plant_id`,
  );
  signPlants = sg.map((r) => Number(r.plant_id));
  const [sp] = await db().query<any[]>('SELECT id, code, lat, lng FROM explore_spots WHERE active = 1 ORDER BY code');
  spots = sp.map((r) => ({
    id: Number(r.id),
    code: r.code,
    lat: r.lat == null ? null : Number(r.lat),
    lng: r.lng == null ? null : Number(r.lng),
  }));
  // spots without coordinates skip the GPS check: give them coordinates so the loose distance check runs too
  for (const [i, p] of spots.entries())
    if (p.lat == null || p.lng == null)
      await db().query('UPDATE explore_spots SET lat = ?, lng = ? WHERE id = ?', [
        SPOT_COORDS(i).lat,
        SPOT_COORDS(i).lng,
        p.id,
      ]);
});

test.afterAll(async () => {
  for (const p of spots)
    await db().query('UPDATE explore_spots SET lat = ?, lng = ? WHERE id = ?', [p.lat, p.lng, p.id]);
});

test.beforeEach(async () => {
  await resetPlayers();
});

const station = (id: number) => stations.find((s) => s.id === id)!;

/** the fixed printed code of a station: BCQ:S:<id>:<sig> (backend/src/modules/checkins/qr.ts) */
function stationQr(id: number): string {
  const sig = createHmac('sha256', station(id).qr_secret).update(`S${id}`).digest('base64url').slice(0, 16);
  return `BCQ:S:${id}:${sig}`;
}

// ── raw results exactly as each game's onEnd reports them (shared/src/rules/steps/<game>.ts) ─────────────────
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** time limit of a game (seconds, or questions × seconds each) as the server's plausibility check reads it */
function limitSec(game: GameId, mode: Mode): number | null {
  const p = (S_.difficulty[game]?.[mode] ?? {}) as Record<string, unknown>;
  if (num(p.seconds)) return num(p.seconds);
  if (num(p.seconds_each) && num(p.questions)) return num(p.seconds_each) * num(p.questions);
  return null;
}

/** smallest raw count whose round(raw ÷ of × 10) is the step */
const ratioRaw = (step: number, of: number) => {
  for (let r = 0; r <= of; r++) if (Math.round((r / of) * 10) === step) return r;
  throw new Error(`no raw for step ${step} of ${of}`);
};

function rawFor(game: GameId, mode: Mode, step: number): RawResult {
  const p = (S_.difficulty[game]?.[mode] ?? {}) as Record<string, unknown>;
  const rule = S_.step_rules[game] as any;
  const limit = limitSec(game, mode);
  // a plausible length: well inside the limit and above every "too fast" threshold (04 §10)
  const durationMs = limit ? Math.round(limit * 1000 * 0.6) : 30_000;
  const base = { durationMs };
  let raw: RawResult;
  switch (rule.type) {
    case 'thresholds':
      raw = { ...base, rawScore: step === 0 ? 0 : rule.thresholds[mode][step - 1] };
      break;
    case 'count':
      raw = { ...base, rawScore: Math.ceil((step * rule.max) / 10) };
      break;
    case 'ratio':
      raw = { ...base, rawScore: ratioRaw(step, rule.of) };
      break;
    case 'ratio_of_param':
      raw = { ...base, rawScore: ratioRaw(step, num(p[rule.param], 10)) };
      break;
    case 'per_level':
      raw = {
        ...base,
        rawScore: step / rule.per_level,
        finishedLevels: step / rule.per_level,
        extra: { levels: num(p.levels, 5), time_up: 0 },
      };
      break;
    case 'accuracy':
    case 'in_range_ratio':
      raw = { ...base, rawScore: step * 10 };
      break;
    case 'moves_time': {
      // lotuspuzzle (par moves per grid) · fb_orchidmatch (pairs × 3): solved at par = 10, one move over = 9
      const par =
        game === 'lotuspuzzle'
          ? rule.par_moves[String(num(p.grid, 3))]
          : (rule.par_moves?.[String(num(p.pairs, 6))] ?? num(p.pairs, 6) * 3);
      const moves = step === 10 ? par : par + Math.ceil(par * 0.25 * (10 - step - 1)) + 1;
      const extra =
        game === 'lotuspuzzle'
          ? { solved: 1, moves, seconds: 60, correct: 1 }
          : { pairsFound: num(p.pairs, 6), flips: moves, seconds: 20 };
      raw = { ...base, rawScore: game === 'lotuspuzzle' ? 1 : num(p.pairs, 6), extra };
      break;
    }
    case 'levels_hearts_time': {
      // levels 6 + hearts 2 + time 2: all levels, every heart, full clock = 10; half the clock = 9
      const secs = num(p.seconds, 60);
      raw = {
        ...base,
        rawScore: num(p.levels, 3),
        finishedLevels: num(p.levels, 3),
        livesLeft: num(p.hearts, 3),
        extra: { timeLeft: step === 10 ? secs : secs / 2 },
      };
      break;
    }
    case 'steadiness':
      raw = { ...base, rawScore: step, extra: { shots: Array.from({ length: rule.shots }, () => step / 10) } };
      break;
    default:
      throw new Error(`no raw builder for ${game} (${rule.type})`);
  }
  // the test's own raw must score what it claims, with the same shared rules the server uses
  expect(computeStep(game, raw, mode, S_), `${game} ${mode} raw → step ${step}`).toBe(step);
  return raw;
}

const gpFor = (step: number, mode: Mode) => playGp(atkFor(step, mode, S_.atk_table), S_.gp_sources, mode);

// ── API player ────────────────────────────────────────────────────────────────────────────────────────────
let playSeq = 0;
const clientId = () => `e2efull-${Date.now().toString(36)}-${(playSeq += 1)}`;

async function buyRun(api: APIRequestContext, mode: Mode) {
  const r = await api.post('/api/orders', { data: { kind: 'solo', mode, seats: 1, method: 'promptpay' } });
  expect(r.status(), await r.text()).toBe(201);
  const { order } = await r.json();
  const w = await api.post('/api/webhooks/payment', {
    data: { provider: 'mock', order_code: order.order_code, status: 'paid' },
  });
  expect(w.ok(), await w.text()).toBe(true);
}

async function checkin(api: APIRequestContext, stationId: number) {
  const r = await api.post('/api/checkins', { data: { qr: stationQr(stationId) } });
  expect(r.status(), await r.text()).toBe(200);
  const body = await r.json();
  expect(body).toMatchObject({ kind: 'station', station_id: stationId });
  return body as { token: string; gp_awarded: number; plays_left: number };
}

async function sendPlay(api: APIRequestContext, token: string, game: GameId, isFallback: boolean, raw: RawResult) {
  return api.post('/api/plays', {
    data: {
      checkin_token: token,
      game_type: game,
      is_fallback: isFallback,
      raw,
      duration_ms: raw.durationMs,
      events_digest: null,
      client_started_at: new Date().toISOString(),
      client_play_id: clientId(),
    },
  });
}

/** check in + play a station through the API; returns the POST /plays answer */
async function apiStation(
  api: APIRequestContext,
  mode: Mode,
  stationId: number,
  step: number,
  opts: { fallback?: boolean } = {},
) {
  const st = station(stationId);
  const game = opts.fallback ? st.fallback_game : st.game_type;
  const ci = await checkin(api, stationId);
  const r = await sendPlay(api, ci.token, game, !!opts.fallback, rawFor(game, mode, step));
  expect(r.status(), await r.text()).toBe(200);
  const out = await r.json();
  expect(out).toMatchObject({ station_id: stationId, step, flagged: false, flag_reason: null });
  return { ...out, checkin_gp: ci.gp_awarded };
}

async function ledger(userId: number) {
  const [rows] = await db().query<any[]>(
    'SELECT reason, delta, ref_type, ref_id, note FROM gp_ledger WHERE user_id = ? ORDER BY id',
    [userId],
  );
  return rows.map((r) => ({ ...r, delta: Number(r.delta) }));
}
const ledgerSum = async (userId: number) => (await ledger(userId)).reduce((n, r) => n + r.delta, 0);
const ledgerCount = async (userId: number, reason: string) =>
  (await ledger(userId)).filter((r) => r.reason === reason).length;

async function cardOf(userId: number, stationId: number) {
  const [[c]] = await db().query<any[]>(
    `SELECT uc.id, uc.best_step, uc.atk, uc.tier, uc.best_play_id FROM user_cards uc
       JOIN season_stations ss ON ss.card_template_id = uc.template_id AND ss.station_id = ?
      WHERE uc.user_id = ?`,
    [stationId, userId],
  );
  return c
    ? { ...c, best_step: c.best_step == null ? null : Number(c.best_step), atk: c.atk == null ? null : Number(c.atk) }
    : null;
}

// ── browser: a signed-in player whose camera is refused ───────────────────────────────────────────────────
async function playerPage(browser: Browser, info: TestInfo, api: APIRequestContext): Promise<Page> {
  const u = info.project.use;
  const context = await browser.newContext({
    baseURL: u.baseURL,
    viewport: u.viewport ?? undefined,
    deviceScaleFactor: u.deviceScaleFactor,
    locale: u.locale,
    timezoneId: u.timezoneId,
    reducedMotion: u.reducedMotion,
    storageState: await api.storageState(), // the session cookie of the API player (same localhost origin)
  });
  // the camera permission is refused ("Block"): every getUserMedia call fails the way a browser reports it
  await context.addInitScript(() => {
    const md = navigator.mediaDevices;
    if (md) md.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
  });
  const page = await context.newPage();
  guard(page);
  return page;
}

/** Scanner → type today's code → Station → เริ่ม! → GameIntro → เริ่ม! (countdown) */
async function scanAndStart(page: Page, stationId: number) {
  await page.goto('/scan');
  await expect(page.getByRole('heading', { name: t('scanner_title') })).toBeVisible();
  await page.getByLabel(t('scanner_manual'), { exact: true }).fill(stationQr(stationId));
  await page.getByRole('button', { name: t('scanner_go'), exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/station/${stationId}$`));
  await expect(page.getByText(t('station_no_n', { n: stationId }), { exact: true })).toBeVisible();
  await page.getByRole('link', { name: t('common_start'), exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/station/${stationId}/intro$`));
  await expect(page.getByText(t('gameintro_station_n', { n: stationId }), { exact: true })).toBeVisible();
  await page.getByRole('button', { name: t('common_start'), exact: true }).click();
}

const playsResponse = (page: Page, timeout = 120_000) =>
  page.waitForResponse((r) => new URL(r.url()).pathname === '/api/plays' && r.request().method() === 'POST', {
    timeout,
  });

/** in-page player for fb_frog (no test hook in the game): taps the pond when the next pad covers the landing ring */
function frogPlayer(catchShare: number) {
  let lastTap = 0;
  let gone = 0;
  const loop = (now: number) => {
    const field = document.querySelector<HTMLElement>('[data-testid="frog-field"]');
    if (!field) {
      if (!gone) gone = now;
      if (now - gone > 3000) return; // the page moved on (Result)
    } else gone = 0;
    const pad = document.querySelector<HTMLElement>('[data-testid="frog-pad-next"]');
    const ring = document.querySelector<HTMLElement>('[data-testid="frog-ring"]');
    if (field && field.dataset.phase === 'stand' && pad && ring) {
      const p = pad.getBoundingClientRect();
      const r = ring.getBoundingClientRect();
      const dy = Math.abs(p.top + p.height / 2 - (r.top + r.height / 2));
      if (dy <= p.width * catchShare * 0.6 && now - lastTap > 150) {
        lastTap = now;
        field.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            pointerId: 3,
            pointerType: 'touch',
            isPrimary: true,
            button: 0,
            buttons: 1,
          }),
        );
      }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

/** pipes in the real page: read every tile (kind from its image, rotation from its transform) and turn the tiles of
 *  a path from the source column to the sink column; all levels. Waits so the game lasts a believable time. */
async function solvePipes(page: Page, mode: Mode, minMs: number) {
  const levels = num((S_.difficulty.pipes?.[mode] as any)?.levels, 5);
  const grid = page.getByRole('grid');
  await expect(grid).toBeVisible();
  const started = Date.now();
  for (let level = 0; level < levels; level++) {
    const tiles = await grid.getByRole('button').evaluateAll((btns) =>
      btns.map((b) => {
        const img = b.querySelector('img')!;
        return { src: img.getAttribute('src') ?? '', tf: img.style.transform };
      }),
    );
    const n = Math.round(Math.sqrt(tiles.length));
    expect(n * n).toBe(tiles.length);
    const parsed: Tile[] = tiles.map(({ src, tf }) => {
      const kind: Kind = /pipe_straight/.test(src) ? 'straight' : 'corner';
      const deg = Number(/rotate\((-?[\d.]+)deg\)/.exec(tf)?.[1]);
      expect(Number.isFinite(deg), `rotation of a pipe tile: ${tf}`).toBe(true);
      const rot = ((((deg - (kind === 'straight' ? 90 : -90)) % 360) + 360) % 360) as Tile['rot'];
      return { kind, rot };
    });
    let puzzle: Puzzle = { n, src: srcCol(n), dst: dstCol(n), tiles: parsed, path: [] };
    const plan = pipePath(puzzle);
    const last = level + 1 === levels;
    const clicks: number[] = [];
    for (const [i, rot] of plan) for (let k = 0; k < ((rot - parsed[i].rot) / 90 + 4) % 4; k++) clicks.push(i);
    expect(clicks.length, `level ${level + 1} needs turns`).toBeGreaterThan(0);
    for (const [k, i] of clicks.entries()) {
      if (last && k === clicks.length - 1) {
        const wait = minMs - (Date.now() - started);
        if (wait > 0) await page.waitForTimeout(wait);
      }
      // force: the idle hint makes a tile pulse forever (never "stable" for a normal click)
      await grid.getByRole('button').nth(i).click({ force: true });
      // a finger: well under the tap-rate flag (04 §10, > 15 taps/s); wide margin because a busy machine can hand
      // several queued clicks to the page at once
      await page.waitForTimeout(250);
      puzzle = {
        ...puzzle,
        tiles: puzzle.tiles.map((tl, j) => (j === i ? { ...tl, rot: ((tl.rot + 90) % 360) as Tile['rot'] } : tl)),
      };
      if (flow(puzzle).solved) break;
    }
    expect(flow(puzzle).solved, `level ${level + 1} solved`).toBe(true);
    if (!last) {
      // "ผ่านด่าน" shows for a moment and taps are ignored until the next level is on screen
      await expect(page.getByRole('status')).toBeVisible();
      await expect(page.getByRole('status')).toBeHidden();
    }
  }
}

/** a rotation for each tile of one path: water enters the source tile from the top and leaves the sink tile downward */
function pipePath(p: Puzzle): Map<number, Tile['rot']> {
  const STEP: Record<number, [number, number]> = { [N]: [-1, 0], [S]: [1, 0], [E]: [0, 1], [W]: [0, -1] };
  const OPP: Record<number, number> = { [N]: S, [S]: N, [E]: W, [W]: E };
  const chosen = new Map<number, Tile['rot']>();
  const seen = new Set<number>();
  const dfs = (i: number, inDir: number): boolean => {
    seen.add(i);
    const r = Math.floor(i / p.n);
    const c = i % p.n;
    for (const rot of [0, 90, 180, 270] as Tile['rot'][]) {
      const o = openings({ kind: p.tiles[i].kind, rot });
      if (!(o & inDir)) continue;
      const out = o & ~inDir;
      chosen.set(i, rot);
      if (r === p.n - 1 && c === p.dst && out === S) return true;
      const [dr, dc] = STEP[out];
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nc < 0 || nr >= p.n || nc >= p.n) continue;
      const j = nr * p.n + nc;
      if (seen.has(j)) continue;
      if (dfs(j, OPP[out])) return true;
    }
    chosen.delete(i);
    seen.delete(i);
    return false;
  };
  if (!dfs(p.src, N)) throw new Error('pipes: no path through this grid');
  return chosen;
}

// ── the run ───────────────────────────────────────────────────────────────────────────────────────────────
interface Variant {
  mode: Mode;
  /** a station first played at step 9 (the "step 10 everywhere" bonus must wait for its replay) */
  nineAt?: number;
  /** collect all 25 species in the run: explorer spots + plant signs, station 5 (UI) is the 25th */
  set?: boolean;
  /** station 8's camera game is opened in the UI first (camera refused → FallbackNotice → fb_rainforest) */
  arCheck8?: boolean;
}

const VARIANTS: Variant[] = [
  { mode: 'easy', set: true, arCheck8: true },
  { mode: 'medium', nineAt: 3 },
  { mode: 'hard' },
];

for (const v of VARIANTS) {
  test(`full run · ${v.mode} · 10 stations, camera fallback, bonuses, replays, RunComplete`, async ({
    browser,
  }, info) => {
    test.setTimeout(300_000);
    const { mode } = v;
    const gp = S_.gp_sources;
    const gp10 = gpFor(10, mode);
    let frogExtra = 0;
    let replayExtra = 0;
    const phone = newPhone();
    const nickname = `ครบรอบ${mode}`;
    const api = await apiPlayer(info.project.use.baseURL!, phone, nickname);
    await buyRun(api, mode);
    const [[u]] = await db().query<any[]>('SELECT id FROM users WHERE phone = ?', [phone]);
    const userId = Number(u.id);
    const [[run]] = await db().query<any[]>('SELECT id, play_mode, status FROM runs WHERE user_id = ?', [userId]);
    const runId = Number(run.id);
    expect(run).toMatchObject({ play_mode: mode, status: 'active' });

    const page = await playerPage(browser, info, api);

    // ── station 8 (easy): the AR game asks for the camera, is refused, the backup game takes over by itself
    if (v.arCheck8) {
      await scanAndStart(page, 8);
      await expect(page).toHaveURL(/\/station\/8\/fallback$/, { timeout: 20_000 });
      await expect(page.getByRole('heading', { name: t('fallbacknotice_camera_unavailable') })).toBeVisible();
      await page.getByRole('button', { name: t('fallbacknotice_play_now'), exact: true }).click({ force: true }); // pulses
      await expect(page).toHaveURL(/\/station\/8\/play\?fallback=1$/);
      await expect(page.getByTestId('fb-frame')).toBeVisible();
      // leave from the pause menu: that attempt does not count
      await page
        .getByRole('button', { name: t('common_pause'), exact: true })
        .first()
        .click();
      await page.getByRole('button', { name: t('gamepause_quit_game'), exact: true }).click();
      await expect(page).toHaveURL(/\/station\/8$/);
      const [[none]] = await db().query<any[]>('SELECT COUNT(*) AS n FROM plays WHERE user_id = ?', [userId]);
      expect(Number(none.n)).toBe(0);
    }

    // ── 8 stations through the API: main games, station 8 with its backup game (is_fallback), one at step 9 (medium)
    const firstSteps = new Map<number, number>();
    for (const id of [1, 2, 3, 4, 6, 7, 8, 9]) {
      const step = id === v.nineAt ? 9 : 10;
      const out = await apiStation(api, mode, id, step, { fallback: id === 8 });
      firstSteps.set(id, step);
      // station 8 was already checked in through the Scanner (easy): the check-in GP is paid once per run
      expect(out.checkin_gp).toBe(v.arCheck8 && id === 8 ? 0 : gp.checkin);
      expect(out.gp_awarded).toBe(gpFor(step, mode)); // ATK of the mode row ÷ the mode divisor rounded to tens, station 6 too (04 §3)
      expect(out.previous_step).toBeNull();
      expect(out.upgraded).toBe(true);
      expect(out.run_just_completed).toBe(false);
      expect(out.run_completed).toBe(false);
      expect(out.bonuses).toEqual([]);
      if (id === 6) expect(out).toMatchObject({ atk: null, tier: 'heritage' });
      else expect(out.atk).toBe(atkFor(step, mode, S_.atk_table));
    }
    const [[fb8]] = await db().query<any[]>(
      'SELECT game_type, is_fallback FROM plays WHERE user_id = ? AND station_id = 8',
      [userId],
    );
    expect(fb8).toMatchObject({ game_type: station(8).fallback_game, is_fallback: 1 });

    // a game that does not belong to the station is refused (main game sent as fallback / another station's backup)
    const ci8 = await checkin(api, 8);
    for (const [game, fb] of [
      [station(8).game_type, true],
      [station(10).fallback_game, true],
      [station(8).fallback_game, false],
    ] as [GameId, boolean][]) {
      const bad = await sendPlay(api, ci8.token, game, fb, rawFor(game, mode, 10));
      expect(bad.status(), await bad.text()).toBe(400);
      expect((await bad.json()).error.code).toBe('GAME_MISMATCH');
    }

    // ── 25 species (easy): explorer cards E1–E3 (GPS checked loosely) and every plant sign, before the last station
    let explorerGp = 0;
    let scanGp = 0;
    if (v.set) {
      const [sp0] = spots;
      const far = await api.post(`/api/explore/${sp0.id}/plays`, {
        data: {
          game_type: 'explorer_lens',
          raw: rawFor('explorer_lens', mode, 10),
          duration_ms: 30_000,
          events_digest: null,
          client_started_at: new Date().toISOString(),
          client_play_id: clientId(),
          lat: 13.75,
          lng: 100.5,
          accuracy: 10,
        },
      });
      expect(far.status(), await far.text()).toBe(409);
      for (const [i, sp] of spots.entries()) {
        const at = sp.lat != null && sp.lng != null ? { lat: sp.lat, lng: sp.lng } : SPOT_COORDS(i);
        const r = await api.post(`/api/explore/${sp.id}/plays`, {
          data: {
            game_type: 'explorer_lens',
            raw: rawFor('explorer_lens', mode, 10),
            duration_ms: 30_000,
            events_digest: null,
            client_started_at: new Date().toISOString(),
            client_play_id: clientId(),
            lat: at.lat + 0.00005,
            lng: at.lng,
            accuracy: 8,
          },
        });
        expect(r.status(), await r.text()).toBe(200);
        const out = await r.json();
        const want = exploreGp(atkFor(10, mode, S_.atk_table), gp);
        expect(out).toMatchObject({
          spot_id: sp.id,
          step: 10,
          gp_awarded: want,
          run_just_completed: false,
          flagged: false,
        });
        explorerGp += want;
      }
      for (const plantId of signPlants) {
        const r = await api.post('/api/checkins', { data: { qr: `BCQ:P:${plantId}` } });
        expect(r.status(), await r.text()).toBe(200);
        expect(await r.json()).toMatchObject({
          kind: 'sign',
          plant_id: plantId,
          first_time: true,
          gp_awarded: gp.scan,
        });
        scanGp += gp.scan;
      }
      // 23 of 25 species (8 stations + 3 explorer + 12 signs): no set bonus, no secret card yet
      expect(await ledgerCount(userId, 'set_bonus')).toBe(0);
      const [[have]] = await db().query<any[]>(
        `SELECT COUNT(DISTINCT t.plant_id) AS n FROM user_cards uc JOIN card_templates t ON t.id = uc.template_id
          WHERE uc.user_id = ? AND t.kind <> 'secret'`,
        [userId],
      );
      expect(Number(have.n)).toBe(23);
    }

    // ── station 10 in the UI: butterfly AR → camera refused → FallbackNotice → fb_frog played to the end
    await scanAndStart(page, 10);
    await expect(page).toHaveURL(/\/station\/10\/fallback$/, { timeout: 20_000 });
    await expect(page.getByRole('heading', { name: t('fallbacknotice_camera_unavailable') })).toBeVisible();
    await expect(page.getByText(t('fallbacknotice_same_card'), { exact: true })).toBeVisible();
    await page.getByRole('button', { name: t('fallbacknotice_play_now'), exact: true }).click({ force: true });
    await expect(page).toHaveURL(/\/station\/10\/play\?fallback=1$/);
    await expect(page.getByTestId('frog-field')).toBeVisible();
    await expect(page.getByTestId('frog-ring')).toBeVisible();
    const frogSent = playsResponse(page);
    await page.evaluate(frogPlayer, CATCH);
    // the frog reaches the target (game over by itself) or the clock runs out ("ดูผล" on the time-up overlay)
    // (the game's own "ดูผล" button ends it early: only the host's time-up dialog is pressed)
    const timeUp = page.getByRole('dialog').getByRole('button', { name: t('gametimeup_see_results'), exact: true });
    await Promise.race([
      page.waitForURL(/\/station\/10\/result$/, { timeout: 120_000 }),
      timeUp.waitFor({ timeout: 120_000 }).then(() => timeUp.dispatchEvent('click')),
    ]);
    const frogRes = await frogSent;
    expect(frogRes.status(), await frogRes.text()).toBe(200);
    const frog = await frogRes.json();
    const frogReq = frogRes.request().postDataJSON();
    expect(frogReq).toMatchObject({ game_type: station(10).fallback_game, is_fallback: true });
    await expect(page).toHaveURL(/\/station\/10\/result$/);
    await expect(page.getByRole('img', { name: t('result_level_n', { n: frog.step }) })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(`+${thNum(frog.gp_awarded)} GP`, { exact: true })).toBeVisible();
    expect(frog.gp_awarded).toBe(gpFor(frog.step, mode));
    expect(frog.run_just_completed).toBe(false);
    const [[p10]] = await db().query<any[]>(
      'SELECT game_type, is_fallback, step FROM plays WHERE user_id = ? AND station_id = 10',
      [userId],
    );
    expect(p10).toMatchObject({ game_type: station(10).fallback_game, is_fallback: 1, step: frog.step });
    if (frog.step < 10) {
      // the frog fell short: replay station 10 with the main game at step 10 → paid in full too
      const up = await apiStation(api, mode, 10, 10);
      frogExtra = gpFor(frog.step, mode);
      expect(up.gp_awarded).toBe(gp10);
      expect(up).toMatchObject({ previous_step: frog.step, upgraded: true });
    }
    if (v.set) expect(await ledgerCount(userId, 'set_bonus')).toBe(0); // 24 of 25: still none

    // ── station 5 in the UI as the 10th station: Scanner → Station → GameIntro → pipes → Result → RunComplete
    const runBefore = await (await api.get('/api/me/run/current')).json();
    expect(runBefore.run).toMatchObject({ id: runId, stations_done: 9, stations_total: 10, status: 'active' });
    await scanAndStart(page, 5);
    await expect(page).toHaveURL(/\/station\/5\/play$/, { timeout: 15_000 });
    const pipesSent = playsResponse(page);
    // limit × 15 % is the "too fast" line for step ≥ 8 (04 §10); the clock stops while a level is cleared
    await solvePipes(page, mode, (limitSec('pipes', mode) ?? 60) * 1000 * 0.15 + 8000);
    const pipesRes = await pipesSent;
    expect(pipesRes.status(), await pipesRes.text()).toBe(200);
    const last = await pipesRes.json();
    expect(pipesRes.request().postDataJSON()).toMatchObject({
      game_type: 'pipes',
      is_fallback: false,
      raw: { finishedLevels: 5 },
    });
    const perfectNow = !v.nineAt;
    const wantBonuses = [
      { kind: 'complete_bonus', gp: gp.complete_bonus },
      ...(perfectNow ? [{ kind: 'perfect_bonus', gp: gp.perfect_bonus }] : []),
      ...(v.set ? [{ kind: 'set_bonus', gp: gp.set_bonus }] : []),
    ];
    expect(last, `flag_reason: ${last.flag_reason}`).toMatchObject({
      station_id: 5,
      step: 10,
      gp_awarded: gp10,
      run_just_completed: true,
      run_completed: true,
      flagged: false,
    });
    expect([...last.bonuses].sort((a: any, b: any) => a.kind.localeCompare(b.kind))).toEqual(
      [...wantBonuses].sort((a, b) => a.kind.localeCompare(b.kind)),
    );
    await expect(page).toHaveURL(/\/station\/5\/result$/);
    await expect(page.getByRole('img', { name: t('result_level_n', { n: 10 }) })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(`+${thNum(gp10)} GP`, { exact: true })).toBeVisible();
    for (const b of wantBonuses)
      await expect(page.getByText(t(`result_bonus_${b.kind}`, { gp: thNum(b.gp) }), { exact: true })).toBeVisible();
    if (!perfectNow)
      await expect(
        page.getByText(t('result_bonus_perfect_bonus', { gp: thNum(gp.perfect_bonus) }), { exact: true }),
      ).toHaveCount(0);

    // ── the run is complete
    const cur = await (await api.get('/api/me/run/current')).json();
    expect(cur.run).toMatchObject({ id: runId, stations_done: 10, stations_total: 10, status: 'completed' });
    expect(cur.run.stations).toHaveLength(10);
    const sum1 = await (await api.get(`/api/me/runs/${runId}/summary`)).json();
    expect(sum1).toMatchObject({ stations_passed: 10, stations_total: 10, mode });
    expect(sum1.stations.every((s: any) => s.passed)).toBe(true);
    const bonusOf = (s: any, kind: string) => s.bonuses.find((b: any) => b.kind === kind);
    expect(bonusOf(sum1, 'complete_bonus')).toEqual({ kind: 'complete_bonus', gp: gp.complete_bonus, awarded: true });
    expect(bonusOf(sum1, 'perfect_bonus').awarded).toBe(perfectNow);
    expect(bonusOf(sum1, 'set_bonus').awarded).toBe(!!v.set);
    expect(sum1.perfect_stations).toBe(perfectNow ? 10 : 9);
    // run score (04 §6): best ATK of the 9 hero cards + up to 3 explorer cards on the scale of the mode, station 6 left out
    const heroAtk = [1, 2, 3, 4, 5, 7, 8, 9, 10].reduce(
      (n, id) => n + atkFor(id === v.nineAt ? 9 : 10, mode, S_.atk_table),
      0,
    );
    const exploreAtk = v.set ? spots.length * atkFor(10, mode, S_.atk_table) : 0;
    const fullAtk = 12 * atkFor(10, mode, S_.atk_table);
    expect(sum1.run_score_cap).toBe({ easy: 8000, medium: 9000, hard: 10000 }[mode]);
    expect(sum1.run_score).toBe(
      Math.round((Math.min(heroAtk + exploreAtk, fullAtk) * sum1.run_score_cap) / fullAtk / 10) * 10,
    );
    // GP (04 §5): every change is a ledger row; total of the run == ledger == balance == the rules
    const expectGp = (nineDone: boolean) =>
      10 * gp.checkin +
      9 * gp10 +
      (v.nineAt ? gpFor(9, mode) + (nineDone ? gp10 : 0) : gp10) +
      frogExtra +
      (nineDone ? replayExtra : 0) +
      gp.complete_bonus +
      (perfectNow || nineDone ? gp.perfect_bonus : 0) +
      explorerGp +
      scanGp +
      (v.set ? gp.set_bonus : 0);
    expect(await ledgerSum(userId)).toBe(expectGp(false));
    expect(sum1.gp.total).toBe(await ledgerSum(userId));
    expect(sum1.gp_balance).toBe(await ledgerSum(userId));
    expect(cur.gp_balance).toBe(await ledgerSum(userId));
    expect(await ledgerCount(userId, 'complete_bonus')).toBe(1);
    expect(await ledgerCount(userId, 'perfect_bonus')).toBe(perfectNow ? 1 : 0);

    // ── RunComplete (from the Result page's "finish" link)
    await page.getByRole('link', { name: t('result_finish_run'), exact: true }).click();
    await expect(page).toHaveURL(/\/run\/complete$/);
    await expect(page.getByRole('heading', { name: t('runcomplete_all_10') })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(t('runcomplete_run_score'), { exact: true })).toBeVisible();
    await expect(page.getByText(thNum(sum1.run_score), { exact: true }).first()).toBeVisible();
    const bonusBox = page.locator('[data-run-bonuses]');
    await expect(bonusBox.getByText(t('runcomplete_bonus_complete', { gp: thNum(gp.complete_bonus) }))).toBeVisible();
    await expect(bonusBox.getByText(t('runcomplete_bonus_perfect', { gp: thNum(gp.perfect_bonus) }))).toHaveCount(
      perfectNow ? 1 : 0,
    );
    await expect(bonusBox.getByText(t('runcomplete_bonus_set', { gp: thNum(gp.set_bonus) }))).toHaveCount(
      v.set ? 1 : 0,
    );
    // today's rank: shown unless a result of the run waits for review (04 §6 "ผลที่ถูก flag ไม่ขึ้นอันดับ")
    const [[pending]] = await db().query<any[]>(
      "SELECT COUNT(*) AS n FROM plays WHERE run_id = ? AND review_status = 'pending'",
      [runId],
    );
    const rankBadge = page.getByRole('img', { name: /อันดับ \d+ ของวันนี้/ });
    if (Number(pending.n) === 0) {
      expect(sum1.rank_today).toBe(1); // the only run of the day (players are reset before each test)
      await expect(page.getByRole('img', { name: t('runcomplete_rank_today_aria', { rank: 1 }) })).toBeVisible();
    } else {
      expect(sum1.rank_today).toBeNull();
      await expect(rankBadge).toHaveCount(0);
    }
    await expect(
      page.getByRole('group', {
        name: t('runcomplete_gp_balance_aria', { gp: thNum(sum1.gp_balance), baht: sum1.discount_baht }),
      }),
    ).toBeVisible();

    // ── replays (04 §4)
    // worse result: still its own full GP, the card keeps its best step / ATK
    const before1 = await cardOf(userId, 1);
    const worse = await apiStation(api, mode, 1, 5);
    replayExtra += gpFor(5, mode);
    expect(worse).toMatchObject({
      gp_awarded: gpFor(5, mode),
      upgraded: false,
      previous_step: 10,
      run_just_completed: false,
      run_completed: true,
      bonuses: [],
    });
    expect(await cardOf(userId, 1)).toEqual(before1);
    expect(before1).toMatchObject({ best_step: 10, atk: atkFor(10, mode, S_.atk_table) });
    // worse at the heritage station 6 too (no ATK: the step decides)
    const before6 = await cardOf(userId, 6);
    const worse6 = await apiStation(api, mode, 6, 7);
    replayExtra += gpFor(7, mode);
    expect(worse6).toMatchObject({ gp_awarded: gpFor(7, mode), upgraded: false, previous_step: 10 });
    expect(await cardOf(userId, 6)).toEqual(before6);

    if (v.nineAt) {
      // better result at the step-9 station: paid in full, the card is upgraded, and now every station is at
      // step 10 → the "step 10 everywhere" bonus is paid by this play, once
      const nine = v.nineAt;
      expect(await cardOf(userId, nine)).toMatchObject({ best_step: 9, atk: atkFor(9, mode, S_.atk_table) });
      const better = await apiStation(api, mode, nine, 10);
      expect(better).toMatchObject({
        gp_awarded: gp10,
        upgraded: true,
        previous_step: 9,
        run_just_completed: false,
      });
      expect(better.bonuses).toEqual([{ kind: 'perfect_bonus', gp: gp.perfect_bonus }]);
      expect(await cardOf(userId, nine)).toMatchObject({ best_step: 10, atk: atkFor(10, mode, S_.atk_table) });
      // a third play at the same station (step 10 again): nothing more, no second bonus
      const same = await apiStation(api, mode, nine, 10);
      replayExtra += gp10;
      expect(same).toMatchObject({ gp_awarded: gp10, bonuses: [] });
      expect(await ledgerCount(userId, 'perfect_bonus')).toBe(1);
    } else {
      // 3 plays a day per station (settings.replays_per_day): the third is allowed, then check-in says no
      const third = await apiStation(api, mode, 1, 10);
      replayExtra += gp10;
      expect(third).toMatchObject({ gp_awarded: gp10, plays_left: S_.replays_per_day - 3 });
      const fourth = await api.post('/api/checkins', { data: { qr: stationQr(1) } });
      expect(fourth.status(), await fourth.text()).toBe(409);
      expect((await fourth.json()).error.code).toBe('REPLAY_LIMIT');
      expect(await ledgerCount(userId, 'perfect_bonus')).toBe(1);
    }

    if (v.set) {
      // the set bonus and the secret card are given once per season: scanning a sign again changes nothing
      const again = await api.post('/api/checkins', { data: { qr: `BCQ:P:${signPlants[0]}` } });
      expect(await again.json()).toMatchObject({ kind: 'sign', first_time: false, gp_awarded: 0 });
      expect(await ledgerCount(userId, 'set_bonus')).toBe(1);
      const [[secret]] = await db().query<any[]>(
        "SELECT COUNT(*) AS n FROM user_cards uc JOIN card_templates t ON t.id = uc.template_id WHERE uc.user_id = ? AND t.kind = 'secret'",
        [userId],
      );
      expect(Number(secret.n)).toBe(1);
    }

    // ── final GP check after the replays
    const sum2 = await (await api.get(`/api/me/runs/${runId}/summary`)).json();
    expect(bonusOf(sum2, 'perfect_bonus').awarded).toBe(true);
    expect(sum2.perfect_stations).toBe(10);
    expect(await ledgerSum(userId)).toBe(expectGp(true));
    expect(sum2.gp.total).toBe(await ledgerSum(userId));
    expect(sum2.gp_balance).toBe(await ledgerSum(userId));
    const [[cnt]] = await db().query<any[]>(
      'SELECT COUNT(*) AS n FROM checkins WHERE run_id = ? AND first_of_run = 1',
      [runId],
    );
    expect(Number(cnt.n)).toBe(10);
    expect(await ledgerCount(userId, 'checkin')).toBe(10);

    await page.context().close();
    await api.dispose();
  });
}
