import { expect } from '@playwright/test';
import { resetPlayers } from './db';
import {
  apiPlayer,
  chooseMode,
  fillRegister,
  newPhone,
  orderResponse,
  payOnMockGateway,
  sendOtp,
  startToMap,
  texts,
  test,
} from './helpers';

const t = texts('th');

test.beforeEach(async () => {
  await resetPlayers();
});

for (const kind of ['solo', 'team'] as const) {
  test(`signed-in player without a run · ${kind} · buys and reaches the map, not mode select`, async ({
    page,
    context,
    baseURL,
  }) => {
    const phone = newPhone();
    const api = await apiPlayer(baseURL!, phone, 'ผู้เล่นเดิม');
    await api.dispose();

    await page.goto('/?lang=th');
    await page.getByRole('link', { name: t('main_play_now') }).click({ force: true });
    await expect(page).toHaveURL(/\/start\/mode$/);
    await page.getByRole('link', { name: t('main_have_an_account_sign_in') }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.getByLabel(t('common_phone'), { exact: true }).fill(phone);
    await sendOtp(page, t('register_send_otp'));
    await page.getByRole('button', { name: t('login_play'), exact: true }).click();
    await expect(page).toHaveURL(/\/start\/mode$/);

    const ordered = orderResponse(page);
    await chooseMode(page, 'th', kind, 'medium', kind === 'team' ? 4 : undefined);
    await fillRegister(page, {
      lang: 'th',
      nickname: 'ผู้เล่นเดิม',
      phone,
      age: 'adult',
      existing: 'ผู้เล่นเดิม',
      groupName: kind === 'team' ? 'ทีมทดสอบ' : undefined,
    });
    await expect(page).toHaveURL(/\/start\/pay$/);
    const res = await ordered;
    expect(res.status(), await res.text()).toBe(201);
    const body = await res.json();
    await payOnMockGateway(context, body.promptpay_qr);
    await expect(page).toHaveURL(new RegExp(`/start/pay/success\\?order=${body.order.id}$`), { timeout: 15_000 });

    await startToMap(page, 'th');
    await page.waitForTimeout(1500);
    await expect(page).toHaveURL(/\/map$/);
  });
}
