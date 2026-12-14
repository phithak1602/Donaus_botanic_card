import { expect, test, type Page } from '@playwright/test';

const asPlayer = (page: Page, opts: { playable: boolean }) =>
  page.addInitScript(({ playable }) => {
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
    HTMLMediaElement.prototype.canPlayType = () => 'probably';
    if (!playable) return;
    Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { get: () => 4 });
    HTMLMediaElement.prototype.load = function () {};
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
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

const seenFlag = (page: Page) => page.evaluate(() => localStorage.getItem('bcq.introSeen'));

test('first visit: the opening video waits for a tap and can be skipped, then never shows again', async ({ page }) => {
  await asPlayer(page, { playable: true });
  await page.goto('/?lang=th');
  const intro = page.getByTestId('intro');
  await expect(intro).toBeVisible();
  await expect(page.getByTestId('intro-start')).toContainText('แตะเพื่อเริ่ม');
  const skip = page.getByTestId('intro-skip');
  await expect(skip).toHaveText('ข้าม');
  expect((await skip.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(48);

  await skip.click();
  await expect(intro).toHaveCount(0);
  await expect(page.getByRole('link', { name: /เล่นเลย/ })).toBeVisible();
  expect(await seenFlag(page)).toBe('1');

  await page.reload();
  await expect(page.getByRole('link', { name: /เล่นเลย/ })).toBeVisible();
  await expect(page.getByTestId('intro')).toHaveCount(0);
});

test('watching to the end opens the first page and remembers it', async ({ page }) => {
  await asPlayer(page, { playable: true });
  await page.goto('/?lang=th');
  await page.getByTestId('intro-start').click();
  await expect(page.getByTestId('intro')).toHaveAttribute('data-phase', 'playing');
  await expect(page.getByTestId('intro-start')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __played: number }).__played)).toBe(1);

  await page.getByTestId('intro').locator('video').dispatchEvent('ended');
  await expect(page.getByTestId('intro')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /เล่นเลย/ })).toBeVisible();
  expect(await seenFlag(page)).toBe('1');
});

test('while the video plays, the bands above and below follow the picture', async ({ page }) => {
  await asPlayer(page, { playable: true });
  await page.goto('/?lang=th');
  const ambient = page.getByTestId('intro-ambient');
  await expect(ambient).not.toHaveAttribute('data-live', 'true');
  await page.getByTestId('intro-start').click();
  await expect(ambient).toHaveAttribute('data-live', 'true');
});

test('with reduced motion the bands stay as the still poster', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await asPlayer(page, { playable: true });
  await page.goto('/?lang=th');
  await page.getByTestId('intro-start').click();
  await expect(page.getByTestId('intro')).toHaveAttribute('data-phase', 'playing');
  await page.waitForTimeout(600);
  await expect(page.getByTestId('intro-ambient')).not.toHaveAttribute('data-live', 'true');
});

test('a video that cannot load opens the first page by itself and tries again next time', async ({ page }) => {
  await page.route('**/intro/intro.mp4', (r) => r.fulfill({ status: 404, body: '' }));
  await asPlayer(page, { playable: false });
  await page.goto('/?lang=th');
  await expect(page.getByRole('link', { name: /เล่นเลย/ })).toBeVisible({ timeout: 8_000 });
  await expect(page.getByTestId('intro')).toHaveCount(0);
  expect(await seenFlag(page)).toBeNull();
});

test('the opening video is not shown to test automation by default', async ({ page }) => {
  await page.goto('/?lang=th');
  await expect(page.getByRole('link', { name: /เล่นเลย/ })).toBeVisible();
  await expect(page.getByTestId('intro')).toHaveCount(0);
});
