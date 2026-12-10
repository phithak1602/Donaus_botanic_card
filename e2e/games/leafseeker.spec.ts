// Game Lab e2e · leafseeker (station 2, ส่องใบหาแมลง 3D). The scene is WebGL (SwiftShader in headless Chromium).
// In the Lab only, window.__leafseekerDebug tells where each bug is on the page and whether a stem hides it;
// the test turns the clump with the keyboard (arrows) until an unfound bug shows, then clicks it like a player.
import { expect, test, type Page } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };

const SEED = 4242;
type Mode = 'easy' | 'medium' | 'hard';
type DebugBug = { id: number; x: number; y: number; r: number; onScreen: boolean; facing: boolean; visible: boolean; found: boolean };

const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const bugs = (page: Page) => page.evaluate(() => ((window as any).__leafseekerDebug?.bugs() ?? []) as DebugBug[]);
const found = async (page: Page) => Number(await page.getByTestId('leaf-frame').getAttribute('data-found'));
const misses = async (page: Page) => Number(await page.getByTestId('leaf-frame').getAttribute('data-misses'));

async function open(page: Page, mode: Mode) {
  await page.goto(`/lab/leafseeker?mode=${mode}&seed=${SEED}&lang=th`);
  await page.waitForFunction(() => !!(window as any).__leafseekerDebug, null, { timeout: 20_000 });
  await frames(page);
}

/** a bug that can be clicked now: visible, on screen and not under a button */
async function clickable(page: Page): Promise<DebugBug | null> {
  const list = (await bugs(page)).filter((b) => !b.found && b.onScreen && b.visible);
  for (const b of list) {
    const ok = await page.evaluate(([x, y]) => (document.elementFromPoint(x, y) as HTMLElement | null)?.dataset.testid === 'leaf-canvas', [b.x, b.y]);
    if (ok) return b;
  }
  return null;
}

/** find `count` bugs: click any one in view, otherwise turn the clump 15° (and tilt after each full turn) */
async function findBugs(page: Page, count: number) {
  const app = page.getByRole('application');
  await app.focus();
  let turns = 0;
  const tilts = ['ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowUp'];
  while ((await found(page)) < count) {
    const b = await clickable(page);
    if (b) {
      const before = await found(page);
      await page.mouse.click(b.x, b.y);
      await expect.poll(() => found(page)).toBe(before + 1);
      await app.focus();
      continue;
    }
    turns++;
    if (turns > 24 * 5) throw new Error('no bug came into view');
    await page.keyboard.press(turns % 24 === 0 ? tilts[(turns / 24) % tilts.length] : 'ArrowLeft');
    await frames(page);
  }
}

async function labResult(page: Page) {
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 10_000 });
  await expect(page.getByTestId('lab-outcome')).toBeVisible();
  return page.evaluate(() => (window as any).__labResult);
}

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`leafseeker · ${mode} · finds all bugs`, async ({ page }) => {
    test.setTimeout(120_000);
    const params = (defaults as any).difficulty.leafseeker[mode];
    await open(page, mode);
    expect(await bugs(page)).toHaveLength(params.bugs);
    if (params.hint_after_s == null) await expect(page.getByRole('button', { name: /คำใบ้/ })).toHaveCount(0);
    else await expect(page.getByRole('button', { name: /คำใบ้ในอีก/ })).toBeDisabled();
    await findBugs(page, params.bugs);
    const r = await labResult(page);
    expect(r.rawScore).toBe(params.bugs);
    expect(r.extra.found).toBe(params.bugs);
    expect(r.extra.misses).toBe(0);
    expect(r.extra.time_up).toBe(0);
    expect(r.step).toBe(10);
  });
}

test('leafseeker · easy · the hint unlocks after hint_after_s and turns the clump to a bug', async ({ page }) => {
  test.setTimeout(90_000);
  const params = (defaults as any).difficulty.leafseeker.easy;
  await open(page, 'easy');
  const hint = page.getByRole('button', { name: 'คำใบ้', exact: true });
  await expect(hint).toBeEnabled({ timeout: (params.hint_after_s + 5) * 1000 });
  await expect(page.getByText('คำใบ้ 1', { exact: true })).toBeVisible();
  // turn away first so the hint has to turn back
  await page.getByRole('application').focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowLeft');
  await hint.click({ force: true }); // it pulses (design) so it is never "stable"
  await expect(page.getByText('คำใบ้ 0', { exact: true })).toBeVisible();
  await page.waitForTimeout(900); // camera turn
  const shown = (await bugs(page)).filter((b) => !b.found && b.onScreen && b.visible && b.facing);
  expect(shown.length).toBeGreaterThan(0);
});

test('leafseeker · hard · wrong taps cost wrong_tap_penalty_s each, time runs out with a low step', async ({ page }) => {
  test.setTimeout(120_000);
  const params = (defaults as any).difficulty.leafseeker.hard;
  await open(page, 'hard');
  await findBugs(page, 2);
  const timer = page.getByRole('timer');
  const secs = async () => {
    const [m, s] = (await timer.innerText()).trim().split(':').map(Number);
    return m * 60 + s;
  };
  // a tap on empty air (top corner of the greenhouse) is free
  const box = (await page.getByTestId('leaf-canvas').boundingBox())!;
  await page.mouse.click(box.x + 20, box.y + 20);
  expect(await misses(page)).toBe(0);
  // Enter taps the centre crosshair: the middle stem, no bug there → wrong tap
  await page.getByRole('application').focus();
  const t0 = await secs();
  await page.keyboard.press('Enter');
  await expect.poll(() => misses(page)).toBe(1);
  await expect(page.getByText(`-${params.wrong_tap_penalty_s} วิ`, { exact: true })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText(`แตะผิด -${params.wrong_tap_penalty_s} วิ`);
  await page.waitForTimeout(300);
  const t1 = await secs();
  expect(t0 - t1).toBeGreaterThanOrEqual(params.wrong_tap_penalty_s);
  expect(t0 - t1).toBeLessThanOrEqual(params.wrong_tap_penalty_s + 2);
  // keep tapping wrong until the penalties use up the clock
  const timeUp = page.getByRole('button', { name: 'ดูผล', exact: true });
  for (let i = 0; i < 40 && !(await timeUp.isVisible()); i++) {
    await page.keyboard.press('Enter');
    await page.waitForTimeout(120);
  }
  await timeUp.click({ force: true }); // pulses
  const r = await labResult(page);
  expect(r.extra.time_up).toBe(1);
  expect(r.rawScore).toBe(2);
  expect(r.step).toBe(2);
  expect(r.extra.misses).toBeGreaterThanOrEqual(Math.floor((params.seconds - 30) / params.wrong_tap_penalty_s));
  expect(r.extra.penalty_s).toBe(r.extra.misses * params.wrong_tap_penalty_s);
  expect(r.durationMs).toBeLessThan(params.seconds * 1000);
});

test('leafseeker · pause stops the clock and input; resume goes on', async ({ page }) => {
  await open(page, 'medium');
  await page.getByRole('button', { name: 'หยุดเกม' }).click();
  const t0 = await page.getByRole('timer').innerText();
  await page.waitForTimeout(1500);
  expect(await page.getByRole('timer').innerText()).toBe(t0);
  await page.getByRole('button', { name: 'เล่นต่อ ▶' }).click({ force: true });
  await expect.poll(() => page.getByRole('timer').innerText(), { timeout: 4000 }).not.toBe(t0);
});
