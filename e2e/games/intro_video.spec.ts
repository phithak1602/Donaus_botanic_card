import { expect, test, type Page } from '@playwright/test';

const asPlayer = (page: Page, opts: { playable: boolean; soundBlocked?: boolean }) =>
  page.addInitScript(({ playable, soundBlocked }) => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    HTMLMediaElement.prototype.canPlayType = () => 'probably';
    if (!playable) return;
    Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { get: () => 4 });
    HTMLMediaElement.prototype.load = function () {};
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (soundBlocked && !this.muted) return Promise.reject(new DOMException('blocked', 'NotAllowedError'));
      (window as unknown as { __played: number }).__played =
        ((window as unknown as { __played?: number }).__played ?? 0) + 1;
      queueMicrotask(() => this.dispatchEvent(new Event('playing')));
      return Promise.resolve();
    };
    HTMLMediaElement.prototype.pause = function () {};
    window.addEventListener(
      'error',
      (e) => {
        if (e.target instanceof HTMLMediaElement) e.stopImmediatePropagation();
      },
      true,
    );
  }, opts);

const toMap = async (page: Page) => {
  await page.goto('/permissions?lang=th');
  await page.getByRole('link', { name: 'ไปแผนที่' }).click();
};

test('after the permissions the opening video plays by itself and skip goes on to the map', async ({ page }) => {
  await asPlayer(page, { playable: true });
  await toMap(page);
  const intro = page.getByTestId('intro');
  await expect(intro).toHaveAttribute('data-phase', 'playing');
  await expect(page.getByTestId('intro-start')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __played: number }).__played)).toBe(1);
  const skip = page.getByTestId('intro-skip');
  await expect(skip).toHaveText('ข้าม');
  expect((await skip.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);
  await skip.click();
  await expect(intro).toHaveCount(0);
  await expect(page).not.toHaveURL(/permissions/);
});

test('watching to the end goes on to the map', async ({ page }) => {
  await asPlayer(page, { playable: true });
  await toMap(page);
  await expect(page.getByTestId('intro')).toHaveAttribute('data-phase', 'playing');
  await page.getByTestId('intro').locator('video').dispatchEvent('ended');
  await expect(page.getByTestId('intro')).toHaveCount(0);
  await expect(page).not.toHaveURL(/permissions/);
});

test('when the browser blocks sound the video plays muted with a tap for sound', async ({ page }) => {
  await asPlayer(page, { playable: true, soundBlocked: true });
  await toMap(page);
  const unmute = page.getByTestId('intro-unmute');
  await expect(unmute).toHaveText('แตะเพื่อเปิดเสียง');
  expect(await page.getByTestId('intro').locator('video').evaluate((v: HTMLVideoElement) => v.muted)).toBe(true);
  await unmute.click();
  await expect(unmute).toHaveCount(0);
  expect(await page.getByTestId('intro').locator('video').evaluate((v: HTMLVideoElement) => v.muted)).toBe(false);
});

test('while the video plays, the bands above and below follow the picture', async ({ page }) => {
  await asPlayer(page, { playable: true });
  await toMap(page);
  await expect(page.getByTestId('intro-ambient')).toHaveAttribute('data-live', 'true');
});

test('with reduced motion the bands stay as the still poster', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await asPlayer(page, { playable: true });
  await toMap(page);
  await expect(page.getByTestId('intro')).toHaveAttribute('data-phase', 'playing');
  await page.waitForTimeout(600);
  await expect(page.getByTestId('intro-ambient')).not.toHaveAttribute('data-live', 'true');
});

test('a video that cannot load goes on to the map by itself', async ({ page }) => {
  await page.route('**/intro/intro.mp4', (r) => r.fulfill({ status: 404, body: '' }));
  await asPlayer(page, { playable: false });
  await toMap(page);
  await expect(page).not.toHaveURL(/permissions/, { timeout: 12_000 });
  await expect(page.getByTestId('intro')).toHaveCount(0);
});

test('the first page no longer plays the video', async ({ page }) => {
  await asPlayer(page, { playable: true });
  await page.goto('/?lang=th');
  await expect(page.getByRole('link', { name: /เล่นเลย/ })).toBeVisible();
  await expect(page.getByTestId('intro')).toHaveCount(0);
});

test('the opening video is not shown to test automation by default', async ({ page }) => {
  await toMap(page);
  await expect(page.getByTestId('intro')).toHaveCount(0);
  await expect(page).not.toHaveURL(/permissions/);
});
