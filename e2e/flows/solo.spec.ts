// docs/03 §1–4 · buying a solo run, in all 3 languages: Main → Mode → Register (OTP) → Payment (PromptPay,
// paid on the mock gateway) → PaySuccess → Tutorial → Permissions → Preload → /map.
// Also: a player under 15 cannot go on without the parent consent (docs/09 PDPA).
import { expect } from '@playwright/test';
import { db, resetPlayers } from './db';
import {
  chooseMode,
  fillRegister,
  newPhone,
  nextButton,
  orderResponse,
  payOnMockGateway,
  startToMap,
  texts,
  type Lang,
  test,
} from './helpers';

test.beforeEach(async () => {
  await resetPlayers();
});

const NICK: Record<Lang, string> = { th: 'ใบบัว', en: 'Lotus', zh: '小荷' };

for (const lang of ['th', 'en', 'zh'] as Lang[]) {
  test(`solo purchase · ${lang} · Main → … → map`, async ({ page, context }) => {
    const t = texts(lang);
    const phone = newPhone();
    await page.goto(`/?lang=${lang}`);
    await expect(page.locator('html')).toHaveAttribute('lang', lang === 'zh' ? 'zh-Hans' : lang);
    await page.getByRole('link', { name: t('main_play_now') }).click();

    await chooseMode(page, lang, 'solo', 'medium');
    const ordered = orderResponse(page);
    await fillRegister(page, { lang, nickname: NICK[lang], phone, age: 'adult' });

    // Payment: the PromptPay order is made as soon as the page opens
    await expect(page).toHaveURL(/\/start\/pay$/);
    await expect(page.getByRole('heading', { name: t('payment_pay') })).toBeVisible();
    const res = await ordered;
    expect(res.status(), await res.text()).toBe(201);
    const body = await res.json();
    expect(body.order).toMatchObject({
      kind: 'solo',
      mode: 'medium',
      seats: 1,
      method: 'promptpay',
      status: 'pending',
      amount: 120,
    });
    expect(body.promptpay_qr).toContain(`/api/payments/mock/checkout/${body.order.order_code}`);
    await expect(page.getByText(t('payment_amount', { amount: '120' }), { exact: true })).toBeVisible();

    await payOnMockGateway(context, body.promptpay_qr);
    // the page polls the order every 2 s and moves on by itself
    await expect(page).toHaveURL(new RegExp(`/start/pay/success\\?order=${body.order.id}$`), { timeout: 15_000 });
    await expect(page.getByRole('heading', { name: t('paysuccess_paid') })).toBeVisible();
    // solo: no invite card
    await expect(page.getByText(t('paysuccess_invite_friends_to_your_team'))).toHaveCount(0);

    const [[u]] = await db().query<any[]>(
      'SELECT id, nickname, age_group, locale, consent_at, guardian_consent_at FROM users WHERE phone = ?',
      [phone],
    );
    expect(u).toMatchObject({ nickname: NICK[lang], age_group: 'adult', locale: lang, guardian_consent_at: null });
    expect(u.consent_at).not.toBeNull();
    const [[o]] = await db().query<any[]>('SELECT status, amount FROM orders WHERE id = ?', [body.order.id]);
    expect(o.status).toBe('paid');
    const [runs] = await db().query<any[]>('SELECT status, play_mode, group_id FROM runs WHERE user_id = ?', [u.id]);
    expect(runs).toEqual([{ status: 'active', play_mode: 'medium', group_id: null }]);

    await startToMap(page, lang);
  });
}

test('under 15 · Next stays off until the parent consent is ticked', async ({ page }) => {
  const lang: Lang = 'th';
  const t = texts(lang);
  const phone = newPhone();
  await page.goto('/?lang=th');
  await page.getByRole('link', { name: t('main_play_now') }).click();
  await chooseMode(page, lang, 'solo', 'easy');

  await fillRegister(page, { lang, nickname: 'น้องมะปราง', phone, age: 'under15', noSubmit: true });
  const parent = page.getByRole('checkbox', { name: t('register_parent_consent'), exact: true });
  await expect(parent).toBeVisible();
  await expect(parent).not.toBeChecked();
  // terms + PDPA ticked, parent not: Next is off and pressing it does nothing
  await expect(nextButton(page, lang)).toBeDisabled();
  await nextButton(page, lang).click({ force: true });
  await expect(page).toHaveURL(/\/start\/register$/);
  const [[none]] = await db().query<any[]>('SELECT COUNT(*) AS n FROM users WHERE phone = ?', [phone]);
  expect(Number(none.n)).toBe(0);

  // 15 or older hides the parent box; back to under 15 it is still required
  await page.getByRole('radio', { name: t('register_15_or_older'), exact: true }).click();
  await expect(parent).toHaveCount(0);
  await expect(nextButton(page, lang)).toBeEnabled();
  await page.getByRole('radio', { name: t('register_under_15'), exact: true }).click();
  await expect(nextButton(page, lang)).toBeDisabled();

  await parent.check();
  await expect(nextButton(page, lang)).toBeEnabled();
  const ordered = orderResponse(page);
  await nextButton(page, lang).click();
  await expect(page).toHaveURL(/\/start\/pay$/);
  // child price for a solo player under 15 (settings.prices.solo_child)
  await expect(page.getByText(t('payment_kind_solo_child'), { exact: false })).toBeVisible();
  const body = await (await ordered).json();
  expect(body.order).toMatchObject({ kind: 'solo', amount: 80 });

  const [[u]] = await db().query<any[]>('SELECT age_group, guardian_consent_at FROM users WHERE phone = ?', [phone]);
  expect(u.age_group).toBe('under15');
  expect(u.guardian_consent_at).not.toBeNull();
});
