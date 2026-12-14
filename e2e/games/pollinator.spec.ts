// Game Lab e2e · pollinator (station 9): fly the bee to the end in all 3 modes, the way a player would.
// No test hook in the game: a small "player" runs inside the page on every animation frame. It looks at what is on
// screen (bee, orchids, branch bottoms and fern tops — found by data-testid), estimates the bee's speed from its
// movement, and holds or releases the playfield with pointer events (the same handlers a finger uses). The flight
// constants come from logic.ts (configFor), so the player predicts the flight like someone who knows the game.
import { expect, test } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };
import { configFor, WORLD_H } from '../../frontend/src/games/pollinator/logic';

const SEED = 9090;
type Mode = 'easy' | 'medium' | 'hard';

/** In-page player: returns nothing, keeps running until window.__labResult appears. */
function startPlayer(phys: { H: number; beeR: number; gravity: number; lift: number; kick: number; maxFall: number; maxRise: number; halfW: number }) {
  // the field is looked up every frame: the Lab may remount the game (e.g. once the language has loaded)
  let field = document.querySelector<HTMLElement>('[data-testid="pollinator-field"]')!;
  let holding = false;
  let lastY: number | null = null;
  let lastT = 0;
  let vy = 0;
  const send = (type: 'pointerdown' | 'pointerup') =>
    field.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: type === 'pointerdown' ? 1 : 0 }));
  const after = (y: number, v: number, hold: boolean, target: number) => {
    const dt = 1 / 60;
    let vv = hold && !holding ? Math.min(v, -phys.kick) : v;
    let yy = y;
    for (let t = 0; t < 0.2; t += dt) {
      vv = Math.max(-phys.maxRise, Math.min(phys.maxFall, vv + (hold ? -phys.lift : phys.gravity) * dt));
      yy += vv * dt;
    }
    return Math.abs(yy - target) + Math.abs(vv) * 0.08;
  };
  const loop = (now: number) => {
    if ((window as unknown as { __labResult?: unknown }).__labResult) {
      if (holding) send('pointerup');
      return;
    }
    const f0 = document.querySelector<HTMLElement>('[data-testid="pollinator-field"]');
    const bee = document.querySelector<HTMLElement>('[data-testid="pollinator-bee"]');
    if (!f0 || !bee) return void requestAnimationFrame(loop);
    if (f0 !== field) {
      field = f0;
      holding = false;
      lastY = null;
    }
    const fr = field.getBoundingClientRect();
    const top = fr.top + field.clientTop, left = fr.left + field.clientLeft;
    const k = field.clientHeight / phys.H;
    const br = bee.getBoundingClientRect();
    const y = (br.top + br.height / 2 - top) / k;
    const bx = (br.left + br.width / 2 - left) / k;
    if (lastY != null && now > lastT) vy = 0.4 * vy + 0.6 * ((y - lastY) / ((now - lastT) / 1000));
    lastY = y;
    lastT = now;
    const gates = [...document.querySelectorAll<HTMLElement>('[data-testid="pollinator-gate"]')]
      .map((g) => {
        const b = g.querySelector('[data-testid="pollinator-branch"]')!.getBoundingClientRect();
        const f = g.querySelector('[data-testid="pollinator-ferns"]')!.getBoundingClientRect();
        return { x: (b.left + b.width / 2 - left) / k, top: (b.bottom - top) / k, bottom: (f.top - top) / k };
      })
      .sort((a, b) => a.x - b.x);
    const orchids = [...document.querySelectorAll<HTMLElement>('[data-testid="pollinator-orchid"][data-done="0"]')].map((o) => {
      const r = o.getBoundingClientRect();
      return { x: (r.left + r.width / 2 - left) / k, y: (r.top + r.height / 2 - top) / k };
    });
    const aim = (g: (typeof gates)[number] | undefined) => {
      if (!g) return phys.H / 2;
      const o = orchids.find((q) => Math.abs(q.x - g.x) < 12);
      return o ? o.y : (g.top + g.bottom) / 2;
    };
    const reach = phys.halfW + phys.beeR + 6;
    let target = phys.H / 2;
    const gi = gates.findIndex((g) => g.x + reach >= bx);
    if (gi >= 0) {
      const g = gates[gi];
      if (g.x - reach <= bx) {
        const pad = phys.beeR + 14;
        const own = orchids.find((q) => Math.abs(q.x - g.x) < 12);
        const want = own ? own.y : aim(gates[gi + 1]);
        target = Math.max(g.top + pad, Math.min(g.bottom - pad, want));
      } else target = aim(g);
    }
    const want = after(y, vy, true, target) < after(y, vy, false, target);
    if (want !== holding) {
      send(want ? 'pointerdown' : 'pointerup');
      holding = want;
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`pollinator · ${mode} · flies to the end`, async ({ page }) => {
    test.setTimeout(100_000);
    const params = (defaults as any).difficulty.pollinator[mode];
    const cfg = configFor(params);
    await page.goto(`/lab/pollinator?mode=${mode}&seed=${SEED}&lang=th`);
    const field = page.getByTestId('pollinator-field');
    await expect(field).toBeVisible();
    await expect(page.getByTestId('pollinator-bee')).toBeVisible();
    // HUD at the start: 0 flowers, full hearts
    await expect(page.getByText(`0/${cfg.target}`)).toBeVisible();
    await page.evaluate(startPlayer, { H: WORLD_H, beeR: cfg.beeR, gravity: cfg.gravity, lift: cfg.lift, kick: cfg.kick, maxFall: cfg.maxFall, maxRise: cfg.maxRise, halfW: cfg.halfW });
    await page.waitForFunction(() => (window as any).__labResult, null, { timeout: (params.seconds + 15) * 1000 });
    const result = await page.evaluate(() => (window as any).__labResult);
    await expect(page.getByTestId('lab-outcome')).toBeVisible();
    console.log(`pollinator ${mode}: flowers ${result.rawScore}, lives ${result.livesLeft}/${cfg.lives}, hits ${result.extra.hits}, missed ${result.extra.missed}, ${Math.round(result.durationMs / 100) / 10}s, time_up ${result.extra.time_up}, step ${result.step}`);
    expect(result.step).toBe(Math.min(10, result.rawScore));
    expect(result.extra.flowers).toBe(cfg.target);
    expect(result.events.taps).toBeGreaterThan(5);
    if (result.rawScore >= cfg.target) {
      // all orchids reached before the clock: not a time-up
      expect(result.extra.time_up).toBe(0);
      expect(result.durationMs).toBeLessThan(params.seconds * 1000);
    } else if (result.livesLeft === 0) expect(result.extra.time_up).toBe(0);
    else expect(result.extra.time_up).toBe(1);
    // a careful player does well in every mode; easy is meant to be finished
    expect(result.step).toBeGreaterThanOrEqual(mode === 'easy' ? 10 : 6);
  });
}

test('pollinator · real mouse hold lifts the bee, release lets it sink; pause freezes it', async ({ page }) => {
  await page.goto(`/lab/pollinator?mode=easy&seed=${SEED}&lang=th`);
  const field = page.getByTestId('pollinator-field');
  const bee = page.getByTestId('pollinator-bee');
  await expect(bee).toBeVisible();
  const box = (await field.boundingBox())!;
  const yOf = async () => {
    const b = (await bee.boundingBox())!;
    return b.y + b.height / 2;
  };
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(300);
  const y0 = await yOf();
  await page.mouse.down();
  await page.waitForTimeout(450);
  const y1 = await yOf();
  await page.mouse.up();
  expect(y1).toBeLessThan(y0 - 20);
  await page.waitForTimeout(1200); // it coasts up for a moment, then sinks
  expect(await yOf()).toBeGreaterThan(y1);
  // pause: the bee stays where it is and the overlay is shown
  await page.getByRole('button', { name: 'หยุดเกม' }).first().click();
  const yp = await yOf();
  await page.waitForTimeout(600);
  expect(Math.abs((await yOf()) - yp)).toBeLessThan(1);
});

test('pollinator · clock runs out → time_up 1; lives run out → time_up 0', async ({ page }) => {
  // a short clock and many lives through the Lab's difficulty editor (settings.difficulty.pollinator.easy)
  await page.goto(`/lab/pollinator?mode=easy&seed=${SEED}&lang=th`);
  await expect(page.getByTestId('pollinator-bee')).toBeVisible();
  const params = { ...(defaults as any).difficulty.pollinator.easy, seconds: 4, lives: 99 };
  const box = page.locator('textarea');
  await box.fill(JSON.stringify(params));
  await box.blur();
  await page.getByRole('button', { name: 'เริ่มใหม่' }).click();
  // GameHost shows GameTimeUp first; its button hands the result on
  const timeUp = page.getByRole('dialog', { name: 'หมดเวลา!' });
  await expect(timeUp).toBeVisible({ timeout: 15_000 });
  await timeUp.getByRole('button', { name: 'ดูผล' }).click({ force: true }); // the button pulses (never "stable")
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 5_000 });
  let result = await page.evaluate(() => (window as any).__labResult);
  expect(result.extra.time_up).toBe(1);
  expect(result.livesLeft).toBeGreaterThan(90); // the idle bee may already have sunk into the first ferns
  expect(result.durationMs).toBeGreaterThanOrEqual(3900);

  // nobody touches the screen: the bee sinks into the ferns until the 5 lives are gone
  await page.goto(`/lab/pollinator?mode=easy&seed=${SEED}&lang=th`);
  await page.evaluate(() => delete (window as any).__labResult);
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 40_000 });
  result = await page.evaluate(() => (window as any).__labResult);
  expect(result.livesLeft).toBe(0);
  expect(result.extra.hits).toBe(5);
  expect(result.extra.time_up).toBe(0);
  expect(result.step).toBeLessThanOrEqual(1);
});
