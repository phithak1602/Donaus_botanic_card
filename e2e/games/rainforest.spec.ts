// Game Lab e2e · station 8: AR ป่าฝน (rainforest_ar) and its fallback ค้นหาในป่าฝน (fb_rainforest).
// fb_rainforest: the Lab's ?seed= rebuilds the same scene with logic.ts, so the test taps every hidden item.
// rainforest_ar: no camera / no gyro → the Lab's FallbackNotice; ?dragLook=1 (Lab-only dev aid) plays without
// camera/gyro: the test turns the view by dragging toward each piece's sector (logic.ts) and taps it.
import { expect, test, type Page } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };
import { baseXform, configFor as fbConfig, makeScene, toScreen } from '../../frontend/src/games/fb_rainforest/logic';
import { V_FOV, configFor as arConfig, makeLayout, type ArObject } from '../../frontend/src/games/rainforest_ar/logic';
import { angleDiff } from '../../frontend/src/games/_shared/gyro';

const SEED = 4242;
type Mode = 'easy' | 'medium' | 'hard';
const MODES: Mode[] = ['easy', 'medium', 'hard'];

async function labResult(page: Page) {
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 10_000 });
  await expect(page.getByTestId('lab-outcome')).toBeVisible();
  return page.evaluate(() => (window as any).__labResult);
}

// ------------------------------------------------------------------ fb_rainforest

for (const mode of MODES) {
  test(`fb_rainforest · ${mode} · finds every hidden item`, async ({ page }) => {
    const params = (defaults as any).difficulty.fb_rainforest[mode];
    const cfg = fbConfig(params);
    await page.goto(`/lab/fb_rainforest?mode=${mode}&seed=${SEED}&lang=th`);
    const frame = page.getByTestId('fb-frame');
    await expect(frame).toBeVisible();
    await page.waitForTimeout(300); // frame measured
    const box = await frame.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + el.clientLeft, y: r.top + el.clientTop, w: el.clientWidth, h: el.clientHeight };
    });
    const f = { w: box.w, h: box.h };
    const t = baseXform(f);
    const scene = makeScene(cfg, SEED);
    const tapAt = (it: (typeof scene.items)[number]) => {
      const p = toScreen(it, t, f);
      return page.mouse.click(box.x + p.x, box.y + p.y);
    };
    // a tap on nothing is only a miss
    await page.mouse.click(box.x + 4, box.y + box.h / 2);
    const decoy = scene.items.find((i) => i.decoy);
    if (decoy) await tapAt(decoy);
    const items = scene.items.filter((i) => !i.decoy);
    for (const [k, it] of items.entries()) {
      await tapAt(it);
      if (k === 2) await expect(page.getByRole('img', { name: 'เจอแล้ว' })).toHaveCount(3);
    }
    const r = await labResult(page);
    expect(r.extra.found).toBe(cfg.items);
    expect(r.extra.misses).toBe(1);
    expect(r.extra.time_up).toBe(0);
    expect(r.rawScore).toBe(decoy ? cfg.items - 1 : cfg.items);
    expect(r.step).toBe(decoy ? 9 : 10);
  });
}

// ------------------------------------------------------------------ rainforest_ar → fallback

test('rainforest_ar · no camera in the Lab → FallbackNotice → fb_rainforest', async ({ page }) => {
  await page.goto('/lab/rainforest_ar?mode=medium&fallback=1&lang=th');
  await expect(page.getByTestId('lab-fallback')).toBeVisible();
  await expect(page.getByTestId('lab-fallback')).toContainText('missing:camera');
  // (LabGame keeps its fallback message across an in-app route change, so open the link's target directly)
  const href = await page.getByTestId('lab-fallback').getByRole('link').getAttribute('href');
  expect(href).toMatch(/^\/lab\/fb_rainforest\?mode=medium/);
  await page.goto(href!);
  await expect(page.getByTestId('fb-frame')).toBeVisible();
});

test('rainforest_ar · no gyro in the Lab → FallbackNotice', async ({ page }) => {
  await page.goto('/lab/rainforest_ar?mode=medium&dragLook=1&lang=th');
  await expect(page.getByTestId('ar-root')).toBeVisible();
  await page.getByLabel('จำลองไม่มีไจโร').check();
  await page.getByRole('button', { name: 'เริ่มใหม่' }).click();
  await expect(page.getByTestId('lab-fallback')).toContainText('missing:gyro');
});

test('rainforest_ar · camera that cannot open (headless) → FallbackNotice', async ({ page }) => {
  await page.goto('/lab/rainforest_ar?mode=medium&lang=th');
  await expect(page.getByTestId('lab-fallback')).toBeVisible({ timeout: 10_000 });
});

test('rainforest_ar · "ไม่ใช้กล้อง" → FallbackNotice', async ({ page }) => {
  await page.goto('/lab/rainforest_ar?mode=medium&dragLook=1&lang=th');
  await page.getByRole('button', { name: 'ไม่ใช้กล้อง' }).click();
  await expect(page.getByTestId('lab-fallback')).toContainText('camera');
});

// ------------------------------------------------------------------ rainforest_ar · dragLook

for (const mode of MODES) {
  test(`rainforest_ar · ${mode} · dragLook collects every piece`, async ({ page }) => {
    test.setTimeout(120_000);
    const params = (defaults as any).difficulty.rainforest_ar[mode];
    const cfg = arConfig(params);
    await page.goto(`/lab/rainforest_ar?mode=${mode}&seed=${SEED}&dragLook=1&lang=th`);
    const root = page.getByTestId('ar-root');
    await expect(root).toBeVisible();
    const rb = (await root.boundingBox())!;
    const k = rb.height / V_FOV;
    const aim = { x: rb.x + rb.width / 2, y: rb.y + rb.height / 2 + 15 };
    const view = async () => ({ yaw: Number(await root.getAttribute('data-yaw')), pitch: Number(await root.getAttribute('data-pitch')) });
    /** let the game redraw with the new view before reading positions */
    const frames = () => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    /** one drag from the aim point; the view turns by −dx/k (yaw) and +dy/k (pitch) */
    const drag = async (dx: number, dy: number) => {
      await page.mouse.move(aim.x, aim.y);
      await page.mouse.down();
      await page.mouse.move(aim.x + dx, aim.y + dy, { steps: 4 });
      await page.mouse.up();
      await frames();
    };
    const turnTo = async (yaw: number, pitch: number) => {
      for (let guard = 0; guard < 40; guard++) {
        const v = await view();
        const dx = -angleDiff(yaw, v.yaw) * k;
        const dy = (pitch - v.pitch) * k;
        if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
        const c = (n: number) => Math.max(-160, Math.min(160, n));
        await drag(Math.abs(dx) < 10 && dx !== 0 ? Math.sign(dx) * 10 : c(dx), Math.abs(dy) < 10 && dy !== 0 ? Math.sign(dy) * 10 : c(dy));
      }
    };
    const taken = async () => Number(await root.getAttribute('data-collected')) + Number(await root.getAttribute('data-decoy-hits'));
    const box = (sel: ReturnType<typeof root.locator>) => sel.boundingBox({ timeout: 300 }).catch(() => null);
    const collect = async (o: ArObject) => {
      const el = root.locator(`[data-testid="ar-piece"][data-id="${o.id}"]`);
      const before = await taken();
      for (let attempt = 0; attempt < 10; attempt++) {
        if ((await taken()) > before) return; // a slow machine counted the previous tap late
        for (const pitch of [22, -18]) {
          await turnTo(o.center, pitch);
          if (await el.count()) break;
        }
        // bring it to the aim ring (clear of the HUD and the counters), then tap it
        const b = await box(el);
        if (!b) continue; // floated to another spot of its sector: look again
        const off = { x: aim.x - (b.x + b.width / 2), y: aim.y - (b.y + b.height / 2) };
        if (Math.hypot(off.x, off.y) > 12) await drag(off.x, off.y); // (a shorter drag would be a tap)
        const b2 = await box(el);
        if (!b2) continue;
        await page.mouse.click(b2.x + b2.width / 2, b2.y + b2.height / 2);
        await expect.poll(taken, { timeout: 3000 }).toBe(before + 1).catch(() => undefined);
      }
      if ((await taken()) > before) return;
      throw new Error(`piece ${o.id} not collected`);
    };
    const layout = makeLayout(cfg, SEED);
    const decoy = layout.objects.find((o) => o.decoy);
    if (decoy) {
      await collect(decoy);
      await expect(root.getByText('0 / 10')).toBeVisible();
    }
    const pieces = layout.objects.filter((o) => !o.decoy).sort((a, b) => a.center - b.center);
    for (const o of pieces) await collect(o);
    const r = await labResult(page);
    expect(r.extra.collected).toBe(cfg.pieces);
    expect(r.extra.time_up).toBe(0);
    expect(r.rawScore).toBe(decoy ? cfg.pieces - 1 : cfg.pieces);
    expect(r.step).toBe(decoy ? 9 : 10);
  });
}
