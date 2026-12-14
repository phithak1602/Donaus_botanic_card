import { expect, test, type Page } from '@playwright/test';
import { texts } from '../flows/helpers';

const t = texts('th');
const ME = {
  id: 41,
  nickname: 'แม่มะลิ',
  age_group: 'adult',
  locale: 'th',
  prefs: {},
  phone_masked: '081-xxx-2222',
  gp_balance: 40,
};
const KID = { id: 42, nickname: 'น้องข้าวหอม', age_group: 'under15', run_today: { done: 3, total: 10 }, cards: 9 };
const SELF = { id: 41, nickname: 'แม่มะลิ', age_group: 'adult', run_today: null, cards: 12 };

interface Api {
  signedIn: boolean;
  players: (typeof SELF)[];
  playersFail?: boolean;
  run: { status: string } | null;
  redeemOk: boolean;
  calls: string[];
  bodies: Record<string, unknown>;
}

const fresh = (over: Partial<Api> = {}): Api => ({
  signedIn: true,
  players: [SELF, KID],
  run: null,
  redeemOk: true,
  calls: [],
  bodies: {},
  ...over,
});

async function mockApi(page: Page, api: Api) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.replace(/^\/api/, '');
      api.calls.push(`${req.method()} ${path}`);
      if (req.method() === 'POST') api.bodies[path] = req.postDataJSON();
      const json = (body: unknown, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (path === '/me' && req.method() === 'GET')
        return api.signedIn ? json(ME) : json({ error: { code: 'NO_SESSION', message: 'no session' } }, 401);
      if (path === '/me/run/current') return json({ run: api.run, gp_balance: 40 });
      if (path === '/auth/players')
        return api.playersFail
          ? json({ error: { code: 'INTERNAL', message: 'x' } }, 500)
          : json({ players: api.players, current: ME.id });
      if (path === '/auth/switch') return json({ player: { ...ME, id: KID.id, nickname: KID.nickname } });
      if (path === '/auth/transfer') return json({ code: 'tok.en.sig', expires_in: 300 });
      if (path === '/auth/transfer/redeem') {
        const used = api.calls.filter((c) => c === 'POST /auth/transfer/redeem').length > 1;
        if (!api.redeemOk || used) return json({ error: { code: 'TRANSFER_INVALID', message: 'x' } }, 400);
        api.signedIn = true;
        return json({ player: ME });
      }
      if (path === '/settings/public') return json({ languages: { enabled: ['th', 'en', 'zh'] } });
      return json({ error: { code: 'NOT_FOUND', message: 'not mocked' } }, 404);
    },
  );
}

test('switch player lists the other players of the number and signs in as the one tapped', async ({ page }) => {
  const api = fresh();
  await mockApi(page, api);
  await page.goto('/me?lang=th');
  await page.getByTestId('me-switch-player').click();
  const sheet = page.getByTestId('switch-player');
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText(t('profile_switch_now', { name: ME.nickname }));
  const choices = sheet.getByTestId('player-choice');
  await expect(choices).toHaveCount(1);
  await expect(choices.first()).toContainText(KID.nickname);
  await choices.first().click();
  await expect(page).toHaveURL(/\/start\/mode$/);
  expect(api.bodies['/auth/switch']).toEqual({ player_id: KID.id });
});

test('switch player with an active run goes back to the map', async ({ page }) => {
  await mockApi(page, fresh({ run: { status: 'active' } }));
  await page.goto('/me?lang=th');
  await page.getByTestId('me-switch-player').click();
  await page.getByTestId('switch-player').getByTestId('player-choice').first().click();
  await expect(page).toHaveURL(/\/map$/);
});

test('switch player on a number with one player says how to add one', async ({ page }) => {
  await mockApi(page, fresh({ players: [SELF] }));
  await page.goto('/me?lang=th');
  await page.getByTestId('me-switch-player').click();
  await expect(page.getByTestId('switch-player-empty')).toHaveText(t('profile_switch_only_one'));
});

test('switch player that cannot load offers to try again, and the close button shuts it', async ({ page }) => {
  const api = fresh({ playersFail: true });
  await mockApi(page, api);
  await page.goto('/me?lang=th');
  await page.getByTestId('me-switch-player').click();
  const sheet = page.getByTestId('switch-player');
  await expect(sheet.getByRole('alert').first()).toHaveText(t('profile_load_failed'));
  api.playersFail = false;
  await sheet.getByRole('button', { name: t('common_try_again'), exact: true }).click();
  await expect(sheet.getByTestId('player-choice')).toHaveCount(1);
  await page.getByTestId('switch-player-close').click();
  await expect(sheet).toHaveCount(0);
});

const fresh5 = new RegExp(`^${t('profile_transfer_left', { time: '(5:00|4:5\\d)' })}$`);

test('move to a new phone shows a QR with a countdown, then a new QR once it expires', async ({ page }) => {
  await page.clock.install();
  const api = fresh();
  await mockApi(page, api);
  await page.goto('/me?lang=th');
  await page.getByTestId('me-transfer').click();
  const sheet = page.getByTestId('transfer-device');
  await expect(sheet.getByRole('img', { name: t('profile_transfer_qr_alt') })).toBeVisible();
  await expect(page.getByTestId('transfer-status')).toHaveText(fresh5);
  await expect(sheet).toContainText(t('profile_transfer_steps', { name: ME.nickname }));
  const again = page.getByTestId('transfer-new');
  await expect(again).toBeHidden();
  const before = await again.boundingBox();
  await page.clock.fastForward('05:01');
  await expect(page.getByTestId('transfer-status')).toHaveText(t('profile_transfer_expired'));
  await expect(again).toBeVisible();
  expect(await again.boundingBox()).toEqual(before);
  await again.click();
  await expect(page.getByTestId('transfer-status')).toHaveText(fresh5);
  expect(api.calls.filter((c) => c === 'POST /auth/transfer')).toHaveLength(2);
});

test('a new phone opening the QR link is signed in and lands on the map', async ({ page }) => {
  const api = fresh({ signedIn: false, run: { status: 'active' } });
  await mockApi(page, api);
  await page.goto('/?transfer=tok.en.sig&lang=th');
  await expect(page).toHaveURL(/\/map$/);
  expect(api.bodies['/auth/transfer/redeem']).toEqual({ code: 'tok.en.sig' });
});

test('a used or expired QR link goes to sign-in and says why', async ({ page }) => {
  await mockApi(page, fresh({ signedIn: false, redeemOk: false }));
  await page.goto('/?transfer=old&lang=th');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('alert')).toHaveText(t('login_transfer_failed'));
});
