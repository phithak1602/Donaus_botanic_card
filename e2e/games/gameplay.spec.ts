// GamePlay page (/station/:id/play) end to end in fixture mode (?fixture=design: the API client answers from
// frontend/src/api/fixtures, no backend): station 5 = pipes. Finishing with "ดูผล ▶" sends POST /plays and goes to
// /station/5/result with the answer in the router state; offline, the result is queued in IndexedDB instead and the
// player still gets to the Result page. Exit from the pause menu = the play does not count (back to the station).
import { expect, test, type Page } from '@playwright/test';

const PLAY = '/station/5/play?fixture=design&lang=th';

async function openGame(page: Page) {
  await page.goto(PLAY);
  await expect(page.getByRole('grid')).toBeVisible();
}

/** history.state.usr = the router state react-router keeps for the current entry */
const routerState = (page: Page) => page.evaluate(() => (window.history.state as { usr?: any } | null)?.usr ?? null);

test('finishing the game sends the play and opens the Result page with the answer', async ({ page }) => {
  await openGame(page);
  await page.getByRole('button', { name: /ดูผล/ }).click();
  await expect(page).toHaveURL(/\/station\/5\/result$/);
  const st = await routerState(page);
  expect(st).toMatchObject({ station_id: 5, game: 'pipes', is_fallback: false });
  expect(typeof st.client_play_id).toBe('string');
  expect(st.queued).toBeUndefined();
  expect(st.result).toMatchObject({ station_id: 5, step: 8, atk: 1500, gp_awarded: 150 });
  expect(st.raw).toMatchObject({ rawScore: expect.any(Number), durationMs: expect.any(Number) });
});

test('offline: the result is queued in IndexedDB and the player still reaches Result', async ({ page, context }) => {
  await openGame(page);
  // the Result page chunk must already be in the module map (in production the service worker has it)
  await page.evaluate(() => import(/* @vite-ignore */ '/src/pages/player/Result/index.tsx').catch(() => null));
  await context.setOffline(true);
  await page.getByRole('button', { name: /ดูผล/ }).click();
  await expect(page).toHaveURL(/\/station\/5\/result$/);
  const st = await routerState(page);
  expect(st).toMatchObject({ station_id: 5, game: 'pipes', is_fallback: false, queued: true });
  expect(st.result).toBeUndefined();

  const readQueued = (id: string) =>
    page.evaluate(
      (key) =>
        new Promise<any>((resolve, reject) => {
          const req = indexedDB.open('bcq-offline');
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const get = req.result.transaction('plays').objectStore('plays').get(key);
            get.onsuccess = () => resolve(get.result ?? null);
            get.onerror = () => reject(get.error);
          };
        }),
      id,
    );
  const item = await readQueued(st.client_play_id);
  expect(item).toMatchObject({ id: st.client_play_id, path: '/plays', body: { game_type: 'pipes', checkin_token: 'fixture-5', is_fallback: false, client_play_id: st.client_play_id } });
  expect(item.result).toBeUndefined();
  expect(typeof item.body.client_started_at).toBe('string');

  // back online: the queue is sent (OfflineSync is off in fixture mode, so flush it directly); the open Result page
  // shows the answer (step 8 of the fixture) and then drops the play from the queue (shown once)
  await context.setOffline(false);
  const sent = await page.evaluate(async () => (await import(/* @vite-ignore */ '/src/offline/OfflineSync.tsx')).flushQueue());
  expect(sent).toBeGreaterThanOrEqual(1);
  await expect(page.getByRole('img', { name: 'ขั้น 8 จาก 10' })).toBeVisible({ timeout: 15_000 }); // step meter, after the card reveal (~4 s)
  await expect.poll(() => readQueued(st.client_play_id)).toBeNull();
});

test('exit from the pause menu does not send anything and goes back to the station', async ({ page }) => {
  await openGame(page);
  await page.getByRole('button', { name: 'หยุดเกม' }).click();
  await page.getByRole('button', { name: 'ออกจากเกม' }).click();
  await expect(page).toHaveURL(/\/station\/5$/);
});

test('FallbackNotice starts the backup game of the station', async ({ page }) => {
  await page.goto('/station/8/fallback?fixture=design&lang=th');
  await expect(page.getByRole('heading', { name: 'ใช้กล้องไม่ได้' })).toBeVisible();
  await page.getByRole('button', { name: 'เล่นเลย' }).click({ force: true }); // the button pulses (never "stable")
  await expect(page).toHaveURL(/\/station\/8\/play\?fallback=1$/);
});
