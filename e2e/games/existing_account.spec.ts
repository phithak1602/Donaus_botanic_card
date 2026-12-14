import { expect, test, type Page } from '@playwright/test';
import { texts } from '../flows/helpers';

const t = texts('th');
const PLAYERS = [
  { id: 41, nickname: 'แม่มะลิ', age_group: 'adult', run_today: null, cards: 12 },
  { id: 42, nickname: 'น้องข้าวหอม', age_group: 'under15', run_today: { done: 3, total: 10 }, cards: 9 },
];
const ME = {
  id: 41,
  nickname: 'แม่มะลิ',
  age_group: 'adult',
  locale: 'th',
  prefs: {},
  phone_masked: '081-xxx-2222',
  gp_balance: 40,
};

interface Api {
  signedIn: boolean;
  run: { status: string } | null;
  canAdd: boolean;
  calls: string[];
}

async function mockApi(page: Page, api: Api) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.replace(/^\/api/, '');
      api.calls.push(`${req.method()} ${path}`);
      const json = (body: unknown, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (path === '/me' && req.method() === 'GET')
        return api.signedIn ? json(ME) : json({ error: { code: 'NO_SESSION', message: 'no session' } }, 401);
      if (path === '/me/run/current') return json({ run: api.run, gp_balance: 40 });
      if (path === '/auth/otp') return json({ sent: true, expires_in: 300, resend_in: 30, dev_code: '482100' });
      if (path === '/auth/verify') return json({ kind: 'choose', players: PLAYERS, can_add: api.canAdd });
      if (path === '/auth/select-player') {
        api.signedIn = true;
        return json({ player: ME });
      }
      if (path === '/users' && req.method() === 'POST') {
        api.signedIn = true;
        return json({ player: { ...ME, id: 43, nickname: 'ใบเตย' } }, 201);
      }
      if (path === '/settings/public') return json({ languages: { enabled: ['th', 'en', 'zh'] } });
      return json({ error: { code: 'NOT_FOUND', message: 'not mocked' } }, 404);
    },
  );
}

async function openRegister(page: Page, nickname = 'ใบเตย') {
  await page.addInitScript(() => sessionStorage.setItem('bcq.flow', JSON.stringify({ kind: 'solo', mode: 'medium' })));
  await page.goto('/start/register?lang=th');
  if (nickname) await page.getByLabel(t('register_game_name'), { exact: true }).fill(nickname);
  await page.getByLabel(t('common_phone'), { exact: true }).fill('0812342222');
  await page.getByRole('button', { name: t('register_send_otp'), exact: true }).click();
}

async function finishForm(page: Page) {
  await page.getByRole('radio', { name: t('register_15_or_older'), exact: true }).click();
  await page.getByRole('checkbox', { name: new RegExp(`^${t('register_i_agree')}`) }).check();
  await page.getByRole('checkbox', { name: new RegExp(`^${t('register_consent')}`) }).check();
  await page.getByRole('button', { name: t('common_next'), exact: true }).click();
}

test('signed out, the first page offers to sign in with the old number', async ({ page }) => {
  await mockApi(page, { signedIn: false, run: null, canAdd: true, calls: [] });
  await page.goto('/?lang=th');
  const link = page.getByTestId('main-sign-in');
  await expect(link).toHaveText(t('main_have_an_account_sign_in'));
  await link.click();
  await expect(page).toHaveURL(/\/login$/);
});

test('signed in, the first page shows no sign-in link and keeps its place', async ({ page }) => {
  await mockApi(page, { signedIn: true, run: null, canAdd: true, calls: [] });
  await page.goto('/?lang=th');
  await expect(page.getByRole('link', { name: /เล่นเลย/ })).toBeVisible();
  await expect(page.getByTestId('main-sign-in')).toHaveCount(0);
});

test('the code is checked as soon as it is in, and a number with accounts offers them before the rest of the form', async ({
  page,
}) => {
  const api: Api = { signedIn: false, run: null, canAdd: true, calls: [] };
  await mockApi(page, api);
  await openRegister(page);
  const dialog = page.getByTestId('existing-accounts');
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('register-phone-verified')).toBeAttached();
  await expect(page.getByRole('radio', { name: t('register_15_or_older'), exact: true })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await expect(dialog.getByRole('heading')).toHaveText(t('register_existing_title'));
  await expect(dialog.getByTestId('player-choice')).toHaveCount(2);
  await dialog.getByTestId('player-choice').filter({ hasText: 'แม่มะลิ' }).click();
  await expect(page).toHaveURL(/\/start\/pay/);
  expect(api.calls).toContain('POST /auth/select-player');
  expect(api.calls).not.toContain('POST /users');
});

test('an old account with a run still going goes straight to the map', async ({ page }) => {
  const api: Api = { signedIn: false, run: { status: 'active' }, canAdd: true, calls: [] };
  await mockApi(page, api);
  await openRegister(page);
  await page.getByTestId('player-choice').filter({ hasText: 'แม่มะลิ' }).click();
  await expect(page).toHaveURL(/\/map/);
});

test('the player can still make a new player on the same number', async ({ page }) => {
  const api: Api = { signedIn: false, run: null, canAdd: true, calls: [] };
  await mockApi(page, api);
  await openRegister(page);
  const create = page.getByTestId('existing-create');
  await expect(create).toHaveText('สร้างผู้เล่นใหม่ชื่อ ใบเตย');
  await create.click();
  await expect(page.getByTestId('existing-accounts')).toHaveCount(0);
  await expect(page.getByTestId('register-phone-verified')).toBeVisible();
  await finishForm(page);
  await expect(page).toHaveURL(/\/start\/pay/);
  expect(api.calls.filter((c) => c === 'POST /auth/verify')).toHaveLength(1);
  expect(api.calls).toContain('POST /users');
});

test('without a game name yet, "new player" goes back to the form and asks for the name', async ({ page }) => {
  await mockApi(page, { signedIn: false, run: null, canAdd: true, calls: [] });
  await openRegister(page, '');
  const create = page.getByTestId('existing-create');
  await expect(create).toHaveText(t('register_existing_create_plain'));
  await create.click();
  await expect(page.getByLabel(t('register_game_name'), { exact: true })).toBeFocused();
});

test('"change number" brings the code boxes back', async ({ page }) => {
  await mockApi(page, { signedIn: false, run: null, canAdd: true, calls: [] });
  await openRegister(page);
  await page.getByTestId('existing-create').click();
  await page.getByTestId('register-change-phone').click();
  await expect(page.getByTestId('register-phone-verified')).toHaveCount(0);
  await expect(page.getByLabel(`${t('register_otp_digit')} 1`, { exact: true })).toHaveValue('');
  await expect(page.getByLabel(t('common_phone'), { exact: true })).toBeFocused();
});

test('a full number offers only the old accounts', async ({ page }) => {
  await mockApi(page, { signedIn: false, run: null, canAdd: false, calls: [] });
  await openRegister(page);
  const dialog = page.getByTestId('existing-accounts');
  await expect(dialog).toContainText(t('register_existing_full'));
  await expect(page.getByTestId('existing-create')).toHaveCount(0);
});
