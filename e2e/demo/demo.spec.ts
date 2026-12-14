// Demo mode (?demo=1, frontend/src/demo): the floating navigator reaches every page without errors, and the main
// paths can be clicked through with the "เดโม:" simulate buttons (no QR camera, OTP, payment, GPS, passwords).
// Runs with the default playwright.config.ts (Vite dev server, fixture API, no backend).
import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';

const TH = JSON.parse(readFileSync(new URL('../../frontend/public/locales/th.json', import.meta.url), 'utf8')) as Record<string, string>;
const NOT_FOUND = TH.errnotfound_h; // "ไม่พบหน้านี้"

/** navigator groups (frontend/src/demo/entries.ts) */
const GROUPS = [
  'เริ่มเกม',
  'เดินสำรวจ + สถานี',
  'เกม 10 สถานี + เกมสำรอง',
  'การ์ด',
  'รางวัล + ร้าน',
  'อันดับ',
  'ดวล',
  'ฉัน',
  'หน้าสถานะ / ข้อผิดพลาด',
  'ร้านค้า (พนักงานร้าน)',
  'หลังบ้าน',
];

/** collects uncaught page errors and fixture gaps ("[fixture] missing …", fixtures/index.ts) */
function watch(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.text().includes('[fixture] missing')) problems.push(m.text());
  });
  return problems;
}

async function enterDemo(page: Page, path = '/') {
  await page.goto(`${path}${path.includes('?') ? '&' : '?'}demo=1`);
  await expect(page.locator('[data-demo-fab]')).toBeVisible();
}

async function openNavigator(page: Page) {
  // a live duel asks "leave the match?" before any navigation: answer it
  const leave = page.locator('#duel-leave-q');
  if (await leave.isVisible()) await page.locator('[role="alertdialog"] button').nth(1).click();
  await page.locator('[data-demo-fab]').click();
  await expect(page.locator('[data-demo-sheet]')).toBeVisible();
}

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(350);
}

// (main path: the app's own buttons pulse forever, so they are clicked with force: Playwright never sees them "stable")

/** a demo simulate button (inline, or inside the collapsed right-edge tab) */
async function demoAction(page: Page, label: string) {
  const btn = page.locator(`[data-demo-action="${label}"]`).first();
  // the slot is a lazy chunk and the previous page can stay on screen while the next one loads: wait for the
  // button itself, opening a collapsed right-edge tab when that is where it lives
  await expect(async () => {
    if (await btn.isVisible()) return;
    const tab = page.locator('[data-demo-toggle][aria-expanded="false"]').first();
    // (the tab may belong to the page that is just leaving: never wait long on it)
    if (await tab.isVisible()) await tab.click({ timeout: 1000 }).catch(() => undefined);
    await expect(btn).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 30_000 });
  await btn.click();
}

test.describe('demo navigator', () => {
  test('lab has the way in, the sheet lists every group, search and language work', async ({ page }) => {
    const problems = watch(page);
    await page.goto('/lab');
    await page.locator('[data-demo-enter]').click();
    await expect(page).toHaveURL(/\/\?demo=1$/);
    await openNavigator(page);
    const titles = await page.locator('[data-demo-sheet] section h3').allTextContents();
    expect(titles.map((t) => t.replace(/\s*\(\d+\)$/, ''))).toEqual(GROUPS);
    const count = await page.locator('[data-demo-entry]').count();
    expect(count).toBeGreaterThan(90);
    await page.locator('[data-demo-search]').fill('DuelArena');
    await expect(page.locator('[data-demo-entry]')).not.toHaveCount(count);
    await page.locator('[data-demo-search]').fill('');
    const sheet = page.locator('[data-demo-sheet]');
    await sheet.getByRole('button', { name: 'EN', exact: true }).click();
    await expect(sheet.getByRole('button', { name: 'EN', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await sheet.getByRole('button', { name: 'ไทย', exact: true }).click();
    await page.locator('[data-demo-sheet]').getByRole('button', { name: 'ปิด', exact: true }).click();
    await expect(page.locator('[data-demo-sheet]')).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  for (const [gi, group] of GROUPS.entries()) {
    test(`visits every entry: ${group}`, async ({ page }) => {
      test.setTimeout(240_000);
      const problems = watch(page);
      await enterDemo(page);
      await openNavigator(page);
      const tos = await page.locator('[data-demo-sheet] section').nth(gi).locator('[data-demo-entry]').evaluateAll((els) => els.map((e) => e.getAttribute('data-demo-entry')!));
      expect(tos.length).toBeGreaterThan(0);
      await page.locator('[data-demo-sheet]').getByRole('button', { name: 'ปิด', exact: true }).click();
      for (const to of tos) {
        await openNavigator(page);
        await page.locator('[data-demo-sheet] section').nth(gi).locator(`[data-demo-entry="${to}"]`).click();
        await settle(page);
        // leaving a live duel asks first (real behaviour): leave
        if (await page.locator('#duel-leave-q').isVisible()) {
          await page.locator('[role="alertdialog"] button').nth(1).click();
          await settle(page);
        }
        const where = `${to} → ${new URL(page.url()).pathname}`;
        // a page that moved on by itself (e.g. a camera game without a camera → its backup game): noted in the report
        if (new URL(page.url()).pathname !== new URL(to, page.url()).pathname) test.info().annotations.push({ type: 'moved on', description: where });
        if (to !== '/404') await expect(page.getByText(NOT_FOUND, { exact: true }), `404 on ${where}`).toHaveCount(0);
        else await expect(page.getByText(NOT_FOUND, { exact: true })).toBeVisible();
        expect(problems, `after ${where}`).toEqual([]);
        // the demo button stays on every page (lab design views use their own root and keep it too)
        await expect(page.locator('[data-demo-fab]'), `demo button on ${where}`).toBeVisible();
      }
    });
  }
});

test.describe('demo simulate buttons', () => {
  test('main path: Login (OTP) → Mode → Payment → Map → scan station 5 → play → Result → cards → rewards → RedeemQR', async ({ page }) => {
    test.setTimeout(180_000);
    const problems = watch(page);
    // Main no longer links to Login (2026-12-08: the link is on Mode, for signed-out players; the demo is signed in)
    await enterDemo(page, '/login');
    await expect(page).toHaveURL(/\/login(\?demo=1)?$/);
    await demoAction(page, 'กรอก OTP อัตโนมัติ · ผู้เล่นใหม่ ▶ เลือกโหมด');
    await expect(page).toHaveURL(/\/start\/mode$/);

    await page.getByRole('button', { name: TH.common_next }).click({ force: true });
    await expect(page).toHaveURL(/\/start\/register$/);
    await demoAction(page, 'ข้าม OTP (ถือว่ายืนยันเบอร์แล้ว)');
    await page.getByRole('button', { name: TH.common_next }).click({ force: true });
    await expect(page).toHaveURL(/\/start\/pay$/);

    await settle(page);
    await demoAction(page, 'ชำระสำเร็จ ▶');
    await expect(page).toHaveURL(/\/start\/pay\/success/);
    await page.getByRole('button', { name: TH.paysuccess_let_s_start }).click({ force: true });
    await expect(page).toHaveURL(/\/tutorial$/);
    await page.locator('a[href="/permissions"]').last().click({ force: true });
    await page.locator('a[href="/map"]').first().click({ force: true });
    await expect(page).toHaveURL(/\/map$/);

    // the scan button is in the popup of a station tapped on the map (2026-12-08)
    await page.getByRole('button', { name: new RegExp(`^${TH.common_station} 5 `) }).click({ force: true });
    // (station 5 sits at the top of the park map, so its popup is at the bottom: on screen, but the page is zoomed to
    // fit (FitScreen) and Playwright's click point misses it, so the tap is sent to the link itself)
    const scanLink = page.getByTestId('station-card').locator('a[href^="/scan"]');
    await expect(scanLink).toBeInViewport();
    await scanLink.dispatchEvent('click');
    await expect(page).toHaveURL(/\/scan\?station=\d+$/);
    await demoAction(page, '5');
    await expect(page).toHaveURL(/\/station\/5$/);
    await page.locator('a[href="/station/5/intro"]').click({ force: true });
    await expect(page).toHaveURL(/\/station\/5\/intro$/);
    await page.getByRole('button', { name: TH.common_start }).click({ force: true });
    await expect(page).toHaveURL(/\/station\/5\/play$/);
    await settle(page);
    await demoAction(page, 'จบเกม (ส่งผล) ▶');
    await expect(page).toHaveURL(/\/station\/5\/result$/);

    // the result is revealed in stages: tap the map button until the page leaves
    await expect(async () => {
      await page.locator('a[href="/map"]').first().click({ timeout: 2000, force: true });
      await expect(page).toHaveURL(/\/map$/, { timeout: 2000 });
    }).toPass({ timeout: 30_000 });
    await page.locator('a[href="/cards"]').first().click({ force: true });
    await expect(page).toHaveURL(/\/cards$/);
    await page.locator('a[href="/rewards"]').first().click({ force: true });
    await expect(page).toHaveURL(/\/rewards$/);
    await settle(page);
    await page.getByRole('button', { name: TH.rewards_use_discount }).click({ force: true });
    await expect(page).toHaveURL(/\/rewards\/redeem\/.+/);
    await settle(page);
    expect(problems).toEqual([]);
  });

  test('shop path: ShopLogin → ShopScan simulate → ShopConfirm', async ({ page }) => {
    const problems = watch(page);
    await enterDemo(page, '/shop/login');
    await demoAction(page, 'เข้าเป็นพนักงานร้าน (ไม่ต้องใช้รหัสผ่าน)');
    await expect(page).toHaveURL(/\/shop(\/scan)?$/);
    await demoAction(page, 'สแกนสำเร็จ · ส่วนลด ▶');
    await expect(page).toHaveURL(/\/shop\/confirm\/DEMO1500$/);
    await settle(page);
    await expect(page.getByText(NOT_FOUND)).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test('back office: AdminLogin → Dashboard', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const problems = watch(page);
    await enterDemo(page, '/admin/login');
    await demoAction(page, 'เข้าเป็นผู้ดูแลระบบ (admin)');
    await expect(page).toHaveURL(/\/admin$/);
    await settle(page);
    await expect(page.getByText('ภาพรวม').first()).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('design prototype buttons do what the design does', async ({ page }) => {
    test.setTimeout(120_000);
    const problems = watch(page);
    await enterDemo(page, '/login');
    await demoAction(page, 'ต้นแบบ: ถ้าเบอร์นี้มีผู้เล่นหลายคน ▶');
    await expect(page).toHaveURL(/\/login\/pick$/);

    await page.goto('/start/mode');
    await demoAction(page, 'ต้นแบบ: จ่ายแบบโรงเรียน ▶');
    await expect(page).toHaveURL(/\/start\/pay\?kind=school$/);
    await settle(page);
    await demoAction(page, 'ต้นแบบ: ถ้าชำระไม่สำเร็จ ▶');
    await expect(page).toHaveURL(/\/start\/pay\/failed/);

    await page.goto('/join?code=4K7Q2M');
    await demoAction(page, 'ต้นแบบ: ถ้ารหัสใช้ไม่ได้ ▶');
    await expect(page).toHaveURL(/\/join\/invalid$/);

    await page.goto('/station/9/result');
    await demoAction(page, 'ต้นแบบ: ถ้าเป็นสถานีสุดท้าย ▶');
    await expect(page).toHaveURL(/\/run\/complete$/);

    await page.goto('/station/8/fallback');
    await demoAction(page, 'จับคู่กล้วยไม้ (สถานี 9)');
    await expect(page).toHaveURL(/\/station\/9\/play\?fallback=1$/);

    await page.goto('/scan');
    await demoAction(page, 'QR ใช้ไม่ได้');
    await expect(page).toHaveURL(/\/err\/qr$/);

    await page.goto('/duel/play/7?state=arena');
    await settle(page);
    await demoAction(page, 'ต้นแบบ: จบ ชนะ');
    await expect(page).toHaveURL(/\/duel\/play\/7\/result\?state=win$/);

    await page.goto('/map');
    await settle(page);
    await demoAction(page, 'เดินถึงจุดสำรวจ E1');
    await expect(page.locator('#explorer-alert-h')).toBeVisible();
    expect(problems).toEqual([]);
  });

  test('demo UI never shows in visual mode, and ?demo=0 leaves demo mode', async ({ page }) => {
    await enterDemo(page);
    await page.goto('/scan?visual=1');
    await settle(page);
    await expect(page.locator('[data-demo-fab]')).toHaveCount(0);
    await expect(page.locator('[data-demo-slot]')).toHaveCount(0);
    await page.goto('/lab?visual=0&demo=0');
    await settle(page);
    await expect(page.locator('[data-demo-fab]')).toHaveCount(0);
    expect(await page.evaluate(() => [sessionStorage.getItem('bcq.demo'), sessionStorage.getItem('bcq.fixture')])).toEqual([null, null]);
  });
});
