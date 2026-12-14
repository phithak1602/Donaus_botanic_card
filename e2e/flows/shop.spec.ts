// docs/03 §7, 04 §8, 08 · the shop app against the real API: a player makes a discount QR (API, player cookie)
// → shop staff sign in (ShopLogin, รหัสร้าน = SHOP-<shop id>) → type the short code (ShopScan) → bill → the page
// shows the allowed discount live → confirm (ShopConfirm) → GP deducted in the ledger → today's list/history/CSV;
// the same code again → ShopError "used"; an unknown code → "not found"; the wrong shop code → refused.
// The shop and its staff account are made with SQL here (the back office page comes later) and removed after.
import { expect } from '@playwright/test';
import bcrypt from 'bcryptjs';
import { db, resetPlayers } from './db';
import { apiPlayer, newPhone, test } from './helpers';

const PASSWORD = 'shop-e2e-pass-1234';
const LOGIN = `e2e_shop_${Date.now() % 1_000_000}`;
const SHOP_NAME = 'ร้านทดสอบ e2e เรือนกระจก';
const STAFF_NAME = 'มะลิทดสอบ';
let shopId = 0;
let staffId = 0;

test.beforeAll(async () => {
  const [s] = await db().query<any>("INSERT INTO shops (name_th, name_en, shop_kind, active) VALUES (?, 'E2E shop', 'drink', 1)", [SHOP_NAME]);
  shopId = Number(s.insertId);
  const [st] = await db().query<any>(
    'INSERT INTO shop_staff (shop_id, display_name, login, password_hash, active) VALUES (?, ?, ?, ?, 1)',
    [shopId, STAFF_NAME, LOGIN, await bcrypt.hash(PASSWORD, 4)],
  );
  staffId = Number(st.insertId);
});

test.afterAll(async () => {
  await db().query('DELETE FROM redemptions WHERE shop_id = ? OR shop_staff_id = ?', [shopId, staffId]);
  await db().query("DELETE FROM audit_log WHERE actor_type = 'shop_staff' AND actor_id = ?", [staffId]);
  await db().query('DELETE FROM shop_staff WHERE id = ?', [staffId]);
  await db().query('DELETE FROM shops WHERE id = ?', [shopId]);
});

test.beforeEach(async () => {
  await resetPlayers();
});

const pad = (n: number) => String(n).padStart(2, '0');

test('shop: sign in → type the short code → bill → confirm → GP deducted; used again → ShopError', async ({ page }, info) => {
  // ── a player with 2,000 GP makes a 1,500 GP discount QR (30 ฿ at 100 GP = 2 ฿)
  const nickname = 'ลูกค้าร้านทดสอบ';
  const player = await apiPlayer(info.project.use.baseURL!, newPhone(), nickname);
  const [[u]] = await db().query<any>('SELECT id FROM users WHERE nickname = ? ORDER BY id DESC LIMIT 1', [nickname]);
  const userId = Number(u.id);
  await db().query("INSERT INTO gp_ledger (user_id, delta, reason, note) VALUES (?, 2000, 'staff_adjust', 'e2e shop')", [userId]);
  const made = await player.post('/api/redemptions', { data: { kind: 'discount', gp: 1500 } });
  expect(made.status(), await made.text()).toBe(201);
  const qr = await made.json();
  expect(qr).toMatchObject({ kind: 'discount', gp: 1500, baht: 30 });
  const code: string = qr.short_code;
  const typed = `${code.slice(0, 4)}-${code.slice(4)}`.toLowerCase();

  // ── no session → login with ?next=; the wrong shop code is refused (and signs out again)
  await page.goto('/shop/scan');
  await expect(page).toHaveURL(/\/shop\/login\?next=%2Fshop%2Fscan$/);
  await expect(page.getByRole('heading', { name: 'เข้าสู่ระบบร้านค้า' })).toBeVisible();
  await page.getByLabel('รหัสร้าน', { exact: true }).fill(`SHOP-${pad(shopId + 1000)}`);
  await page.getByLabel('ชื่อผู้ใช้', { exact: true }).fill(LOGIN);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await expect(page.getByRole('alert')).toContainText('ไม่ใช่ของร้าน');
  await expect(page).toHaveURL(/\/shop\/login/);
  // a wrong password
  await page.getByLabel('รหัสร้าน', { exact: true }).fill(`SHOP-${pad(shopId)}`);
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill('not-the-password');
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await expect(page.getByRole('alert')).toHaveText('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  // the right one
  await page.getByLabel('รหัสผ่าน', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await expect(page).toHaveURL(/\/shop\/scan$/);
  await expect(page.getByRole('heading', { name: SHOP_NAME })).toBeVisible();
  await expect(page.getByText(`พนักงาน: ${STAFF_NAME}`)).toBeVisible();
  await expect(page.getByRole('region', { name: 'รายการวันนี้' })).toContainText('0 รายการ ลด 0.00 บาท');

  // ── an unknown code → ShopError "not found"
  const box = page.getByRole('textbox', { name: 'กรอกรหัสแลกแทนการสแกน' });
  await box.fill('ZZZZ-ZZZZ');
  await page.getByRole('button', { name: 'ตรวจรหัส' }).click();
  await expect(page.getByRole('heading', { name: 'ใช้ส่วนลดไม่ได้' })).toBeVisible();
  await expect(page.getByText('ไม่พบ QR นี้')).toBeVisible();
  await page.getByRole('link', { name: 'สแกนใหม่' }).click();
  await expect(page).toHaveURL(/\/shop\/scan$/);

  // ── the typed short code (lower case, with a dash) → ShopConfirm
  await box.fill(typed);
  await page.getByRole('button', { name: 'ตรวจรหัส' }).click();
  await expect(page).toHaveURL(new RegExp(`/shop/confirm/${code}$`));
  await expect(page.getByRole('heading', { name: 'ยืนยันส่วนลด' })).toBeVisible();
  await expect(page.getByText(nickname, { exact: true })).toBeVisible();
  await expect(page.getByText('ใช้ 1,500 GP ลดได้สูงสุด 30.00 บาท')).toBeVisible();
  await expect(page.getByText(/QR ถูกต้อง ใช้ได้อีก [0-5]:\d\d/)).toBeVisible();
  const confirm = page.getByRole('button', { name: 'ยืนยันและหัก GP' });
  await expect(confirm).toBeDisabled();

  // bill 45 ฿ → at most half = 22 ฿ → 1,100 GP used, 400 GP stay with the player, pays 23 ฿
  await page.getByLabel('ยอดบิลก่อนลด (บาท)').fill('45');
  await expect(page.getByText('−22.00 บาท')).toBeVisible();
  await expect(page.getByText('23.00 บาท', { exact: true })).toBeVisible();
  await expect(page.getByText('หัก 1,100 GP คืนลูกค้า 400 GP')).toBeVisible();
  // a bill under the minimum exchange (500 GP = 10 ฿ → bill ≥ 20 ฿) cannot be confirmed
  await page.getByLabel('ยอดบิลก่อนลด (บาท)').fill('15');
  await expect(page.getByText(/ส่วนลดต้องอย่างน้อย 10.00 บาท/)).toBeVisible();
  await expect(confirm).toBeDisabled();
  await page.getByLabel('ยอดบิลก่อนลด (บาท)').fill('45');

  const res = page.waitForResponse((r) => r.url().includes('/api/shop/redemptions/') && r.request().method() === 'POST');
  await confirm.click();
  expect((await res).status()).toBe(200);
  await expect(page.getByText('หัก GP สำเร็จ')).toBeVisible();
  await expect(page.getByText(`${nickname} หัก 1,100 GP คืนลูกค้า 400 GP`)).toBeVisible();

  // the database: one transaction marked the QR, the shop/staff/bill and the ledger
  const [[r]] = await db().query<any>('SELECT * FROM redemptions WHERE token = ?', [qr.token]);
  expect(r).toMatchObject({ status: 'redeemed', gp_used: 1100, shop_id: shopId, shop_staff_id: staffId });
  expect(Number(r.discount_baht)).toBe(22);
  expect(Number(r.bill_amount)).toBe(45);
  const [led] = await db().query<any>("SELECT delta, ref_type, ref_id FROM gp_ledger WHERE user_id = ? AND reason = 'redeem'", [userId]);
  expect(led).toEqual([{ delta: -1100, ref_type: 'redemption', ref_id: r.id }]);
  const [[bal]] = await db().query<any>('SELECT SUM(delta) AS b FROM gp_ledger WHERE user_id = ?', [userId]);
  expect(Number(bal.b)).toBe(900);

  // ── next customer: today's box counts it; the same code again → ShopError "used"
  await page.getByRole('link', { name: 'สแกนลูกค้าถัดไป' }).click();
  await expect(page).toHaveURL(/\/shop\/scan$/);
  const today = page.getByRole('region', { name: 'รายการวันนี้' });
  await expect(today).toContainText('1 รายการ ลด 22.00 บาท');
  await expect(today).toContainText(` ${nickname}`);
  await box.fill(code);
  await page.getByRole('button', { name: 'ตรวจรหัส' }).click();
  await expect(page.getByRole('heading', { name: 'ใช้ส่วนลดไม่ได้' })).toBeVisible();
  await expect(page.getByText('QR นี้ถูกใช้ไปแล้ว', { exact: true })).toBeVisible();

  // ── history of today + its CSV
  await page.goto('/shop/history');
  await expect(page.getByRole('heading', { name: 'ประวัติวันนี้' })).toBeVisible();
  await expect(page.getByText(`บิล 45.00 บาท ใช้ 1,100 GP โดย ${STAFF_NAME}`)).toBeVisible();
  await expect(page.getByText('−22.00 ฿')).toBeVisible();
  const csvHref = await page.getByRole('link', { name: 'ส่งออก CSV' }).getAttribute('href');
  expect(csvHref).toMatch(/\/api\/shop\/history\.csv\?date=\d{4}-\d{2}-\d{2}$/);
  const csv = await page.request.get(csvHref!);
  expect(csv.status()).toBe(200);
  const text = await csv.text();
  expect(text).toContain(nickname);
  expect(text).toContain(code);

  // ── sign out → the guard sends the page back to the login
  await page.goto('/shop/scan');
  await page.getByRole('button', { name: 'ออกจากระบบ' }).click();
  await expect(page).toHaveURL(/\/shop\/login$/);
  await page.goto('/shop/history');
  await expect(page).toHaveURL(/\/shop\/login\?next=%2Fshop%2Fhistory$/);
  await player.dispose();
});
