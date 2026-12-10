// docs/03 §1 · signing in on a phone that holds several players (children may use a parent's number):
// Login (OTP) → LoginPick → pick a player → /map when that player's run is active, else /start/mode.
import { expect, type Page } from '@playwright/test';
import { resetPlayers } from './db';
import { apiBuySolo, apiPlayer, newPhone, newPlayer, sendOtp, texts, test } from './helpers';

const t = texts('th');

test.beforeEach(async () => {
  await resetPlayers();
});

async function loginToPick(page: Page, phone: string) {
  // signed out: Main → "เล่นเลย" → choose a mode, where "มีบัญชีแล้ว เข้าสู่ระบบ" is (no longer on Main, 2026-12-08)
  await page.goto('/?lang=th');
  await page.getByRole('link', { name: t('main_play_now') }).click({ force: true });
  await expect(page).toHaveURL(/\/start\/mode$/);
  await page.getByRole('link', { name: t('main_have_an_account_sign_in') }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel(t('common_phone'), { exact: true }).fill(phone);
  const code = await sendOtp(page, t('register_send_otp'));
  // mock SMS: the code just sent is already in the boxes, the player only taps play
  for (let i = 0; i < 6; i++) await expect(page.getByLabel(`${t('login_otp_digit')} ${i + 1}`, { exact: true })).toHaveValue(code[i]);
  await page.getByRole('button', { name: t('login_play'), exact: true }).click();
  await expect(page).toHaveURL(/\/login\/pick$/);
  await expect(page.getByText(t('loginpick_title_n', { count: 2 }))).toBeVisible();
}

test('one phone, two players · pick the one with a run → map, the other → choose a mode', async ({
  browser,
  baseURL,
}, info) => {
  const phone = newPhone();
  // two players on the same phone (the parent and a child); only the parent bought today's run
  const parent = await apiPlayer(baseURL!, phone, 'แม่ใบเตย');
  await apiBuySolo(parent);
  await parent.dispose();
  const child = await apiPlayer(baseURL!, phone, 'น้องข้าวหอม', 'under15');
  await child.dispose();

  const a = await newPlayer(browser, info);
  await loginToPick(a.page, phone);
  const pick = a.page.getByRole('radiogroup', { name: t('loginpick_ask') });
  await expect(pick.getByRole('radio')).toHaveCount(2);
  const withRun = pick.getByRole('radio', { name: /แม่ใบเตย/ });
  const noRun = pick.getByRole('radio', { name: /น้องข้าวหอม/ });
  await expect(withRun).toContainText(t('loginpick_run_today', { done: 0, total: 10 }));
  await expect(noRun).toContainText(t('loginpick_run_none'));
  await expect(noRun).toContainText(t('loginpick_child'));
  await withRun.click();
  await expect(a.page).toHaveURL(/\/map$/);
  await a.context.close();

  const b = await newPlayer(browser, info);
  await loginToPick(b.page, phone);
  await b.page
    .getByRole('radiogroup', { name: t('loginpick_ask') })
    .getByRole('radio', { name: /น้องข้าวหอม/ })
    .click();
  await expect(b.page).toHaveURL(/\/start\/mode$/);
  // signed in as the child: Main shows no run to continue, the session is the child's
  const me = await b.page.request.get('/api/me');
  expect((await me.json()).nickname).toBe('น้องข้าวหอม');
  await b.context.close();
});
