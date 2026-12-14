// Testing the real flow on a phone without SMS / payment gateways (SMS_PROVIDER=mock, PAYMENT_PROVIDER=mock):
// the OTP the server did not send goes straight into the boxes (no box on screen, owner 2026-12-08), the Payment
// page shows "จำลอง: จ่ายเงินสำเร็จ / จ่ายไม่สำเร็จ" (frontend/src/components/MockService.tsx; the order is paid only
// by the button), and the map's station card has "จำลองสแกนจุด N".
import { expect, type Page } from '@playwright/test';
import { db, resetPlayers } from './db';
import { apiBuySolo, apiPlayer, chooseMode, closePreload, newPhone, nextButton, orderResponse, texts, test } from './helpers';

const t = texts('th');

test.beforeEach(async () => {
  await resetPlayers();
});

/** Main → Mode → Register with the on-screen OTP → Payment (order made); answers the order body */
async function registerWithMockOtp(page: Page, phone: string, nickname: string) {
  await page.goto('/?lang=th');
  await page.getByRole('link', { name: t('main_play_now') }).click();
  await chooseMode(page, 'th', 'solo', 'easy');
  await expect(page).toHaveURL(/\/start\/register/);
  await page.getByLabel(t('register_game_name'), { exact: true }).fill(nickname);
  await page.getByLabel(t('common_phone'), { exact: true }).fill(phone);
  const send = async () => {
    const [otp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/auth/otp') && r.request().method() === 'POST'),
      page.getByRole('button', { name: t('register_send_otp'), exact: true }).click(),
    ]);
    return (await otp.json()).dev_code as string;
  };
  const first = await send();
  // the code just sent is typed in by itself (owner: an old code stayed in the boxes), no yellow box on screen
  for (let i = 0; i < 6; i++)
    await expect(page.getByLabel(`${t('register_otp_digit')} ${i + 1}`, { exact: true })).toHaveValue(first[i]);
  await expect(page.getByTestId('mock-otp')).toHaveCount(0);
  await expect(page.getByText('ระบบ SMS จำลอง')).toHaveCount(0);
  // another phone number empties the boxes; back to the first number, a new send fills the new code
  await page.getByLabel(t('common_phone'), { exact: true }).fill(newPhone());
  await expect(page.getByLabel(`${t('register_otp_digit')} 1`, { exact: true })).toHaveValue('');
  await page.getByLabel(t('common_phone'), { exact: true }).fill(phone);
  const dev_code = await send();
  for (let i = 0; i < 6; i++)
    await expect(page.getByLabel(`${t('register_otp_digit')} ${i + 1}`, { exact: true })).toHaveValue(dev_code[i]);
  await page.getByRole('radio', { name: t('register_15_or_older'), exact: true }).click();
  await page.getByRole('checkbox', { name: new RegExp(`^${t('register_i_agree')}`) }).check();
  await page.getByRole('checkbox', { name: new RegExp(`^${t('register_consent')}`) }).check();
  const ordered = orderResponse(page);
  await nextButton(page, 'th').click();
  await expect(page).toHaveURL(/\/start\/pay$/);
  const res = await ordered;
  expect(res.status(), await res.text()).toBe(201);
  const body = await res.json();
  expect(body.mock_payment).toBe(true);
  return body.order as { id: number; order_code: string };
}

test('register with the on-screen OTP, then "จำลอง: จ่ายเงินสำเร็จ" → PaySuccess, order paid, run active', async ({ page }) => {
  const phone = newPhone();
  const order = await registerWithMockOtp(page, phone, 'ทดสอบจำลอง');
  const box = page.getByTestId('mock-pay');
  await expect(box).toContainText(order.order_code);
  // nothing is paid by itself: still pending after a few polls
  await page.waitForTimeout(4500);
  await expect(page).toHaveURL(/\/start\/pay$/);
  await box.getByRole('button', { name: 'จำลอง: จ่ายเงินสำเร็จ' }).click();
  await expect(page).toHaveURL(new RegExp(`/start/pay/success\\?order=${order.id}$`));
  await expect(page.getByRole('heading', { name: t('paysuccess_paid') })).toBeVisible();
  const [[o]] = await db().query<any[]>('SELECT status FROM orders WHERE id = ?', [order.id]);
  expect(o.status).toBe('paid');
  const [runs] = await db().query<any[]>('SELECT r.status FROM runs r JOIN users u ON u.id = r.user_id WHERE u.phone = ?', [phone]);
  expect(runs).toEqual([{ status: 'active' }]);
});

test('"จำลอง: จ่ายไม่สำเร็จ" → PayFailed, order failed, no run', async ({ page }) => {
  const phone = newPhone();
  const order = await registerWithMockOtp(page, phone, 'ทดสอบไม่สำเร็จ');
  await page.getByTestId('mock-pay').getByRole('button', { name: 'จำลอง: จ่ายไม่สำเร็จ' }).click();
  await expect(page).toHaveURL(new RegExp(`/start/pay/failed\\?order=${order.id}$`));
  const [[o]] = await db().query<any[]>('SELECT status FROM orders WHERE id = ?', [order.id]);
  expect(o.status).toBe('failed');
  const [runs] = await db().query<any[]>('SELECT r.id FROM runs r JOIN users u ON u.id = r.user_id WHERE u.phone = ?', [phone]);
  expect(runs).toEqual([]);
});

test('login with the mock OTP: the code is in the boxes, one tap on play signs in → map', async ({ page, baseURL }) => {
  const phone = newPhone();
  const api = await apiPlayer(baseURL!, phone, 'ผู้เล่นเดิม');
  await apiBuySolo(api);
  await api.dispose();
  // signed out: Main → "เล่นเลย" → choose a mode, where "มีบัญชีแล้ว เข้าสู่ระบบ" is (no longer on Main, 2026-12-08)
  await page.goto('/?lang=th');
  await page.getByRole('link', { name: t('main_play_now') }).click({ force: true });
  await expect(page).toHaveURL(/\/start\/mode$/);
  await page.getByRole('link', { name: t('main_have_an_account_sign_in') }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel(t('common_phone'), { exact: true }).fill(phone);
  await page.getByRole('button', { name: t('register_send_otp'), exact: true }).click();
  await expect(page.getByLabel(`${t('login_otp_digit')} 6`, { exact: true })).toHaveValue(/^\d$/);
  await expect(page.getByTestId('mock-otp')).toHaveCount(0);
  await page.getByRole('button', { name: t('login_play'), exact: true }).click();
  await expect(page).toHaveURL(/\/map$/);
});

test('map: tap station 3 → its card (greenhouse, plant, game) → "จำลองสแกนจุด 3" checks in like a real scan → Station 3', async ({ page, baseURL }) => {
  const phone = newPhone();
  const api = await apiPlayer(baseURL!, phone, 'นักสแกน');
  await apiBuySolo(api);
  const cookies = (await api.storageState()).cookies;
  await api.dispose();
  await page.context().addCookies(cookies);
  await page.goto('/map?lang=th');
  await closePreload(page, 'th', true);
  // the scanner itself has no mock box any more (camera only)
  await page.getByRole('button', { name: new RegExp(`^${t('common_station')} 3 `) }).click();
  const card = page.getByTestId('station-card');
  await expect(card).toHaveAttribute('data-station', '3');
  await expect(card).toContainText(t('mapscreen_station_n', { n: 3 }));
  await expect(card.getByRole('link', { name: t('mapscreen_scan_here') })).toHaveAttribute('href', '/scan?station=3');
  // the popup closes with its ✕ and opens again on a tap; the house in the corner goes back to the first page
  await card.getByRole('button', { name: t('common_close') }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('link', { name: t('common_home') })).toHaveAttribute('href', '/');
  await page.getByRole('button', { name: new RegExp(`^${t('common_station')} 3 `) }).click();
  await card.getByRole('button', { name: 'จำลองสแกนจุด 3' }).click();
  await expect(page).toHaveURL(/\/station\/3$/);
  const [[c]] = await db().query<any[]>('SELECT c.station_id FROM checkins c JOIN users u ON u.id = c.user_id WHERE u.phone = ?', [phone]);
  expect(c.station_id).toBe(3);
});

test('home-screen app (iPhone): signed in on Safari → manifest carries a code → the app opens signed in → map', async ({ browser, baseURL }) => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const phone = newPhone();
  const api = await apiPlayer(baseURL!, phone, 'ไอโฟน');
  await apiBuySolo(api);
  const cookies = (await api.storageState()).cookies;
  await api.dispose();

  // Safari tab, signed in: <link rel=manifest> points at the hand-off copy, the map's address carries the code
  const safari = await browser.newContext({ userAgent: iphone, viewport: { width: 390, height: 664 } });
  await safari.addCookies(cookies);
  const tab = await safari.newPage();
  await tab.goto('/map?lang=th');
  await expect.poll(() => tab.evaluate(() => document.querySelector<HTMLLinkElement>('link[rel="manifest"]')?.getAttribute('href') ?? '')).toContain('/api/auth/handoff/manifest.webmanifest?code=');
  await expect(tab).toHaveURL(/[?&]handoff=/);
  const href = await tab.evaluate(() => document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.getAttribute('href')!);
  const manifest = await (await tab.request.get(href)).json();
  expect(manifest.start_url).toMatch(/^\/\?handoff=/);
  await safari.close();

  // the home-screen app: its own (empty) cookie jar, standalone, opened at start_url
  const app = await browser.newContext({ userAgent: iphone, viewport: { width: 390, height: 844 } });
  await app.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
  const p = await app.newPage();
  await p.goto(`${manifest.start_url}&lang=th`);
  await expect(p).toHaveURL(/\/map$/, { timeout: 15_000 });
  const me = await (await p.request.get('/api/me')).json();
  expect(me.nickname).toBe('ไอโฟน');
  await app.close();
});
