// docs/03 §6 · live duels through the UI against the real API (Socket.IO /duel):
//   1. bot: DuelLobby → mascot bot → DuelPick ×N (play the preselected card) → DuelResult / DuelLose; bots pay no GP
//   2. friend room, two browsers: A creates a room (DuelRoom), B types the code and joins, both pick every turn
//      until the end; A's deck is far stronger, so A wins 3–0: +duel_win_gp GP for A (gp_ledger 'duel'), B loses
//      and keeps every card.
// Cards are seeded straight into user_cards (no stations played): 5 hero cards per player.
import { expect, type Page } from '@playwright/test';
import { db, resetPlayers } from './db';
import { apiPlayer, newPhone, newPlayer, texts, test } from './helpers';

const t = texts('th');

test.beforeEach(async () => {
  await resetPlayers();
});

/** give a player `n` hero cards of the given ATK (any season), returns the user id */
async function seedCards(phone: string, atk: number, n = 5): Promise<number> {
  const [[u]] = await db().query<any[]>('SELECT id FROM users WHERE phone = ?', [phone]);
  const [tpls] = await db().query<any[]>("SELECT id, season_id FROM card_templates WHERE kind = 'hero' ORDER BY id LIMIT ?", [n]);
  expect(tpls.length, 'seed.sql has hero card templates').toBeGreaterThanOrEqual(n);
  for (const [i, tp] of tpls.entries()) {
    await db().query("INSERT INTO user_cards (user_id, template_id, season_id, best_step, atk, tier, serial) VALUES (?, ?, ?, 10, ?, 'epic', ?)", [
      u.id,
      tp.id,
      tp.season_id,
      atk,
      `E2E-D${u.id}-${i}`,
    ]);
  }
  return Number(u.id);
}

/** a signed-in browser for a player made through the API */
async function signedIn(browser: import('@playwright/test').Browser, info: import('@playwright/test').TestInfo, nickname: string, atk: number) {
  const phone = newPhone();
  const api = await apiPlayer(String(info.project.use.baseURL), phone, nickname);
  const userId = await seedCards(phone, atk);
  const { context, page } = await newPlayer(browser, info);
  await context.addCookies((await api.storageState()).cookies);
  await api.dispose();
  return { context, page, userId };
}

/** play every turn with the preselected (strongest free) card until the result page opens */
async function playToEnd(page: Page, maxMs = 200_000) {
  const end = Date.now() + maxMs;
  const play = page.getByRole('button', { name: t('duelpick_play_card'), exact: true });
  let picks = 0;
  while (!/\/result$/.test(new URL(page.url()).pathname)) {
    expect(Date.now(), 'match finished in time').toBeLessThan(end);
    // count() first: isEnabled() would wait for a button that the result page no longer has
    if ((await play.count()) > 0 && (await play.isEnabled({ timeout: 500 }).catch(() => false))) {
      await play.click({ timeout: 1000 }).then(
        () => (picks += 1),
        () => undefined,
      );
    }
    await page.waitForTimeout(250);
  }
  return picks;
}

const duelGp = async (userId: number) => {
  const [[r]] = await db().query<any[]>("SELECT COALESCE(SUM(delta), 0) AS gp, COUNT(*) AS n FROM gp_ledger WHERE user_id = ? AND reason = 'duel'", [userId]);
  return { gp: Number(r.gp), n: Number(r.n) };
};

test('bot duel · lobby → easy bot → 5 turns → result, no GP', async ({ browser }, info) => {
  test.setTimeout(240_000);
  const { context, page, userId } = await signedIn(browser, info, 'นักดวล', 1500);
  await page.goto('/duel?lang=th');
  await page.locator('a[href="/duel/match?bot=easy"]').click();
  await expect(page).toHaveURL(/\/duel\/play\/\d+$/, { timeout: 15_000 });
  const matchId = Number(new URL(page.url()).pathname.split('/').pop());

  // DuelPick: the rival's bot name in the header, a 10-s ring, 5 cards
  await expect(page.getByRole('group', { name: t('duel_live_hand') }).getByRole('button')).toHaveCount(5);
  await expect(page.getByRole('timer')).toBeVisible();
  const picks = await playToEnd(page);
  expect(picks).toBeGreaterThanOrEqual(3);

  await expect(page).toHaveURL(new RegExp(`/duel/play/${matchId}/result$`));
  const [[m]] = await db().query<any[]>('SELECT match_mode AS mode, status, bot_level FROM matches WHERE id = ?', [matchId]);
  expect(m).toMatchObject({ mode: 'bot', bot_level: 'easy' });
  expect(['finished', 'abandoned']).toContain(m.status);
  // the page shows the outcome; bots never pay GP
  const win = page.getByRole('heading', { name: t('duelresult_you_win') });
  const lose = page.getByRole('heading', { name: t('duellose_so_close') });
  const draw = page.getByRole('heading', { name: t('duel_live_draw_title') });
  await expect(win.or(lose).or(draw)).toBeVisible();
  if (await win.isVisible()) await expect(page.getByText(t('duellobby_no_gp'), { exact: true })).toBeVisible();
  else await expect(page.getByText('GP +0', { exact: true })).toBeVisible();
  expect(await duelGp(userId)).toEqual({ gp: 0, n: 0 });

  // a reload redraws the same outcome from GET /me/duels/:id
  await page.reload();
  await expect(win.or(lose).or(draw)).toBeVisible();
  // "duel again" goes back to the same bot
  await expect(page.getByRole('link', { name: t((await win.isVisible()) ? 'duelresult_duel_again' : 'duellose_duel_again') })).toHaveAttribute(
    'href',
    '/duel/match?bot=easy',
  );
  await context.close();
});

test('friend room · create → join by code → both pick → winner gets GP', async ({ browser }, info) => {
  test.setTimeout(240_000);
  const a = await signedIn(browser, info, 'เจ้าบ้าน', 2600);
  const b = await signedIn(browser, info, 'แขก', 400);

  // A: create a room, read its code
  await a.page.goto('/duel/room?lang=th');
  const codeBox = a.page.getByRole('img', { name: /^รหัสห้อง \d{4}$/ });
  await expect(codeBox).toBeVisible({ timeout: 15_000 });
  const code = (await codeBox.getAttribute('aria-label'))!.match(/\d{4}/)![0];
  await expect(a.page.getByText(t('duelroom_waiting_for_friend'))).toBeVisible();
  await expect(a.page.getByRole('img', { name: t('duelroom_room_qr') })).toBeVisible();

  // B: the join tab, a wrong code first, then the right one
  await b.page.goto('/duel/room?lang=th');
  await b.page.getByRole('tab', { name: t('duelroom_enter_code') }).click();
  const input = b.page.getByLabel(t('duelroom_type_code'));
  await input.fill(code === '1000' ? '1001' : '1000');
  await b.page.getByRole('button', { name: t('duelroom_join'), exact: true }).click();
  await expect(b.page.getByRole('alert')).toHaveText(t('duel_live_err_room_not_found'));
  await input.fill(code);
  await b.page.getByRole('button', { name: t('duelroom_join'), exact: true }).click();

  // both land in the same match
  await expect(b.page).toHaveURL(/\/duel\/play\/\d+$/, { timeout: 15_000 });
  await expect(a.page).toHaveURL(/\/duel\/play\/\d+$/, { timeout: 15_000 });
  const matchId = Number(new URL(a.page.url()).pathname.split('/').pop());
  expect(new URL(b.page.url()).pathname).toBe(`/duel/play/${matchId}`);

  await Promise.all([playToEnd(a.page), playToEnd(b.page)]);

  // A (2,600 ATK cards vs 400) wins every turn: 3–0
  await expect(a.page.getByRole('heading', { name: t('duelresult_you_win') })).toBeVisible();
  await expect(a.page.getByRole('img', { name: t('duel_live_final_score', { me: 3, opp: 0 }) })).toBeVisible();
  await expect(a.page.getByText('+10', { exact: true })).toBeVisible();
  await expect(b.page.getByRole('heading', { name: t('duellose_so_close') })).toBeVisible();
  await expect(b.page.getByText(t('duellose_cards_kept'))).toBeVisible();
  await expect(b.page.getByRole('link', { name: t('duellose_duel_again') })).toHaveAttribute('href', '/duel/room');

  const [[m]] = await db().query<any[]>('SELECT match_mode AS mode, status FROM matches WHERE id = ?', [matchId]);
  expect(m).toEqual({ mode: 'friend', status: 'finished' });
  expect(await duelGp(a.userId)).toEqual({ gp: 10, n: 1 });
  expect(await duelGp(b.userId)).toEqual({ gp: 0, n: 0 });
  // a loss never costs a card
  const [[cards]] = await db().query<any[]>('SELECT COUNT(*) AS n FROM user_cards WHERE user_id = ?', [b.userId]);
  expect(Number(cards.n)).toBe(5);

  await a.context.close();
  await b.context.close();
});

test('random match · any two decks meet (band 100 %, migration 012); a lone player can cancel on a short screen', async ({ browser }, info) => {
  test.setTimeout(120_000);
  const a = await signedIn(browser, info, 'สุ่มเอ', 1000);
  const b = await signedIn(browser, info, 'สุ่มบี', 300); // 1,500 vs 5,000 ATK: far outside the GDD's ±15 %

  // A alone on a short phone: searching, then the bottom cancel button goes back to the lobby
  await a.page.setViewportSize({ width: 360, height: 640 });
  await a.page.goto('/duel/match?lang=th');
  await expect(a.page.getByRole('timer')).toBeVisible({ timeout: 15_000 });
  const cancel = a.page.getByRole('button', { name: t('common_cancel'), exact: true }).last();
  await cancel.click({ timeout: 5000 });
  await expect(a.page).toHaveURL(/\/duel$/, { timeout: 10_000 });
  // the lobby does not send the player back to the search
  await a.page.waitForTimeout(1500);
  await expect(a.page).toHaveURL(/\/duel$/);

  // both search: they meet in one match; the ATK chip shows no ±band
  await a.page.goto('/duel/match?lang=th');
  await expect(a.page.getByRole('timer')).toBeVisible({ timeout: 15_000 });
  await expect(a.page.getByText('ATK 5,000', { exact: true })).toBeVisible();
  await b.page.goto('/duel/match?lang=th');
  await expect(b.page).toHaveURL(/\/duel\/play\/\d+$/, { timeout: 15_000 });
  await expect(a.page).toHaveURL(/\/duel\/play\/\d+$/, { timeout: 15_000 });
  expect(new URL(a.page.url()).pathname).toBe(new URL(b.page.url()).pathname);

  await a.context.close();
  await b.context.close();
});
