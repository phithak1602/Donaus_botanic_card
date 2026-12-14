// Game Lab e2e · station 10: AR จับผีเสื้อ (butterfly_ar). In the Lab there is no camera / gyro: the design photo is
// the background and the view turns with the arrow keys or by dragging (as turning the phone). The test reads where
// every butterfly is (data-wyaw / data-wpitch) and the view (data-yaw / data-pitch on the root), turns toward the
// nearest butterfly of the mission colour, and catches it with the "จับ" button, Space, or a tap on the butterfly.
import { expect, test, type Page } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };
import { configFor } from '../../frontend/src/games/butterfly_ar/logic';
import { angleDiff } from '../../frontend/src/games/_shared/gyro';

const SEED = 4242;
type Mode = 'easy' | 'medium' | 'hard';
type Input = 'keys' | 'drag' | 'tap';

interface Bird {
  slot: number;
  species: string;
  yaw: number;
  pitch: number;
  inRing: boolean;
}
interface Snap {
  yaw: number;
  pitch: number;
  k: number;
  target: string;
  caught: number;
  wrong: number;
  birds: Bird[];
}

const snap = (page: Page): Promise<Snap> =>
  page.getByTestId('bfly-root').evaluate((el: HTMLElement) => ({
    yaw: Number(el.dataset.yaw),
    pitch: Number(el.dataset.pitch),
    k: Number(el.dataset.k),
    target: el.dataset.target ?? '',
    caught: Number(el.dataset.caught),
    wrong: Number(el.dataset.wrong),
    birds: [...el.querySelectorAll<HTMLElement>('[data-testid="bfly"]')].map((b) => ({
      slot: Number(b.dataset.slot),
      species: b.dataset.species ?? '',
      yaw: Number(b.dataset.wyaw),
      pitch: Number(b.dataset.wpitch),
      inRing: b.dataset.inRing === '1',
    })),
  }));

const frames = (page: Page) =>
  page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

async function labResult(page: Page, timeout = 10_000) {
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout });
  await expect(page.getByTestId('lab-outcome')).toBeVisible();
  return page.evaluate(() => (window as any).__labResult);
}

/** turn the view by (dYaw, dPitch) degrees */
async function turn(page: Page, s: Snap, dYaw: number, dPitch: number, input: Input) {
  if (input === 'drag') {
    const area = (await page.getByTestId('bfly-area').boundingBox())!;
    const c = { x: area.x + area.width / 2, y: area.y + area.height / 2 };
    // the view turns by −dx/k (yaw) and +dy/k (pitch); long turns in several drags
    let dx = -dYaw * s.k;
    let dy = dPitch * s.k;
    while (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      const sx = Math.max(-150, Math.min(150, dx));
      const sy = Math.max(-150, Math.min(150, dy));
      // a drag shorter than 8 px is a tap: overshoot first, then come back to the wanted spot
      const ox = Math.hypot(sx, sy) < 12 ? (sx >= 0 ? 20 : -20) : 0;
      await page.mouse.move(c.x, c.y);
      await page.mouse.down();
      await page.mouse.move(c.x + sx + ox, c.y + sy, { steps: 3 });
      if (ox) await page.mouse.move(c.x + sx, c.y + sy, { steps: 2 });
      await page.mouse.up();
      dx -= sx;
      dy -= sy;
    }
    return;
  }
  const press = async (n: number, plus: string, minus: string) => {
    const big = Math.trunc(Math.abs(n) / 4);
    const fine = Math.round(Math.abs(n) - big * 4);
    const key = n >= 0 ? plus : minus;
    for (let i = 0; i < big; i++) await page.keyboard.press(key);
    for (let i = 0; i < fine; i++) await page.keyboard.press(`Shift+${key}`);
  };
  await press(dYaw, 'ArrowRight', 'ArrowLeft');
  await press(dPitch, 'ArrowUp', 'ArrowDown');
}

/** aims at the nearest butterfly of the mission colour and catches it; returns false if nothing was caught */
async function catchOne(page: Page, input: Input) {
  const before = await snap(page);
  const mine = before.birds.filter((b) => b.species === before.target);
  if (!mine.length) {
    await page.waitForTimeout(200); // the next one is on its way (respawn)
    return false;
  }
  const b = mine.reduce((m, x) =>
    Math.abs(angleDiff(x.yaw, before.yaw)) < Math.abs(angleDiff(m.yaw, before.yaw)) ? x : m,
  );
  if (!b.inRing) await turn(page, before, angleDiff(b.yaw, before.yaw), b.pitch - before.pitch, input);
  await frames(page);
  const now = await snap(page);
  const it = now.birds.find((x) => x.slot === b.slot && x.species === before.target);
  if (!it?.inRing) return false; // it flew on: aim again
  if (input === 'tap') await page.locator(`[data-testid="bfly"][data-slot="${b.slot}"]`).click({ force: true });
  else if (input === 'keys') {
    await page.getByTestId('bfly-catch').focus();
    await page.keyboard.press('Space');
  } else await page.getByTestId('bfly-catch').click({ force: true }); // it pulses (never "stable")
  await frames(page);
  return (await snap(page)).caught > before.caught;
}

const PLAN: Record<Mode, Input> = { easy: 'keys', medium: 'drag', hard: 'tap' };

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`butterfly_ar · ${mode} · catches 10 of the mission colours (${PLAN[mode]})`, async ({ page }) => {
    test.setTimeout(120_000);
    const cfg = configFor((defaults as any).difficulty.butterfly_ar[mode]);
    await page.goto(`/lab/butterfly_ar?mode=${mode}&seed=${SEED}&lang=th`);
    await expect(page.getByTestId('bfly-root')).toBeVisible();
    await expect(page.getByTestId('bfly-mission')).toContainText(`ภารกิจ 1/${cfg.quotas.length}`);
    await page.waitForTimeout(300); // play area measured

    // a catch with nothing in the ring is only a miss
    await turn(page, await snap(page), 0, -80, 'keys');
    await page.getByTestId('bfly-catch').click({ force: true });
    await expect.poll(async () => (await snap(page)).caught).toBe(0);
    await turn(page, await snap(page), 0, 80, 'keys');

    let missionsSeen = 1;
    for (let guard = 0; guard < 200 && (await snap(page)).caught < cfg.targets; guard++) {
      const m = (await snap(page)).caught;
      await catchOne(page, PLAN[mode]);
      const s = await snap(page);
      if (s.caught < cfg.targets && s.caught !== m) {
        const n = Number((await page.getByTestId('bfly-mission').innerText()).match(/(\d+)\/\d+/)![1]);
        missionsSeen = Math.max(missionsSeen, n);
      }
    }
    expect(missionsSeen).toBe(cfg.quotas.length);
    const r = await labResult(page);
    expect(r.rawScore).toBe(cfg.targets);
    expect(r.extra.caught).toBe(cfg.targets);
    expect(r.extra.wrong).toBe(0);
    expect(r.extra.misses).toBeGreaterThanOrEqual(1);
    expect(r.extra.missions_done).toBe(cfg.quotas.length);
    expect(r.extra.time_up).toBe(0);
    expect(r.durationMs).toBeLessThan(cfg.seconds * 1000);
    expect(r.step).toBe(10);
  });
}

test('butterfly_ar · a wrong colour is not counted', async ({ page }) => {
  await page.goto(`/lab/butterfly_ar?mode=medium&seed=${SEED}&lang=th`);
  await expect(page.getByTestId('bfly-root')).toBeVisible();
  await page.waitForTimeout(300);
  for (let guard = 0; guard < 40; guard++) {
    const s = await snap(page);
    const other = s.birds.filter((b) => b.species !== s.target);
    const b = other.reduce((m, x) => (Math.abs(angleDiff(x.yaw, s.yaw)) < Math.abs(angleDiff(m.yaw, s.yaw)) ? x : m));
    await turn(page, s, angleDiff(b.yaw, s.yaw), b.pitch - s.pitch, 'keys');
    await frames(page);
    const now = await snap(page);
    // only wrong colours in the ring, so the sights lock on one of them
    if (now.birds.some((x) => x.inRing && x.species === now.target) || !now.birds.some((x) => x.inRing)) continue;
    await page.getByTestId('bfly-catch').click({ force: true });
    await expect.poll(async () => (await snap(page)).wrong).toBe(1);
    expect((await snap(page)).caught).toBe(0);
    return;
  }
  throw new Error('never had only a wrong colour in the sights');
});

test('butterfly_ar · nobody plays: time runs out → time_up 1, step 0', async ({ page }) => {
  await page.goto(`/lab/butterfly_ar?mode=medium&seed=${SEED}&lang=th`);
  await expect(page.getByTestId('bfly-root')).toBeVisible();
  // a short clock through the Lab's difficulty editor (settings.difficulty.butterfly_ar.medium)
  const params = { ...(defaults as any).difficulty.butterfly_ar.medium, seconds: 3 };
  const box = page.locator('textarea');
  await box.fill(JSON.stringify(params));
  await box.blur();
  await page.getByRole('button', { name: 'เริ่มใหม่' }).click();
  const timeUp = page.getByRole('dialog', { name: 'หมดเวลา!' });
  await expect(timeUp).toBeVisible({ timeout: 15_000 });
  await timeUp.getByRole('button', { name: 'ดูผล' }).click({ force: true });
  const r = await labResult(page);
  expect(r.rawScore).toBe(0);
  expect(r.extra.time_up).toBe(1);
  expect(r.extra.caught).toBe(0);
  expect(r.durationMs).toBeGreaterThanOrEqual(2900);
  expect(r.step).toBe(0);
});

test('butterfly_ar · "ดูผล" ends the game early with what was caught', async ({ page }) => {
  await page.goto(`/lab/butterfly_ar?mode=easy&seed=${SEED}&lang=th`);
  await expect(page.getByTestId('bfly-root')).toBeVisible();
  await page.waitForTimeout(300);
  for (let guard = 0; guard < 30 && (await snap(page)).caught < 2; guard++) await catchOne(page, 'keys');
  await page.getByRole('button', { name: 'ดูผล ▶' }).click();
  const r = await labResult(page);
  expect(r.rawScore).toBe(2);
  expect(r.extra.time_up).toBe(0);
  expect(r.step).toBe(2);
});

test('butterfly_ar · no camera / no gyro / camera that cannot open → FallbackNotice → fb_frog', async ({ page }) => {
  await page.goto('/lab/butterfly_ar?mode=medium&fallback=1&lang=th');
  await expect(page.getByTestId('lab-fallback')).toContainText('missing:camera');
  const href = await page.getByTestId('lab-fallback').getByRole('link').getAttribute('href');
  expect(href).toMatch(/^\/lab\/fb_frog\?mode=medium/);

  await page.goto('/lab/butterfly_ar?mode=medium&lang=th');
  await expect(page.getByTestId('bfly-root')).toBeVisible();
  await page.getByLabel('จำลองไม่มีไจโร').check();
  await page.getByRole('button', { name: 'เริ่มใหม่' }).click();
  await expect(page.getByTestId('lab-fallback')).toContainText('missing:gyro');

  // ?live=1 = the real camera + gyro path: headless Chromium has no camera
  await page.goto('/lab/butterfly_ar?mode=medium&live=1&lang=th');
  await expect(page.getByTestId('lab-fallback')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('lab-fallback')).toContainText(/camera|gyro/);
});
