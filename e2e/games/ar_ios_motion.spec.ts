import { expect, test } from '@playwright/test';

test.use({
  permissions: ['camera'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as {
      __motionAsked: number;
      DeviceOrientationEvent: { requestPermission?: () => Promise<string> };
    };
    w.__motionAsked = 0;
    let inTap = false;
    window.addEventListener(
      'click',
      () => {
        inTap = true;
        setTimeout(() => (inTap = false), 0);
      },
      true,
    );
    w.DeviceOrientationEvent.requestPermission = () => {
      w.__motionAsked++;
      return inTap ? Promise.resolve('granted') : Promise.reject(new DOMException('needs a tap', 'NotAllowedError'));
    };
  });
});

const turnPhone = () =>
  window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 40, beta: 90, gamma: 0 }));

for (const game of ['rainforest_ar', 'butterfly_ar'] as const) {
  test(`${game} · iPhone motion permission is asked from a visible tap, then the game starts`, async ({ page }) => {
    await page.goto(`/lab/${game}?mode=medium&live=1&lang=th`);
    const ask = page.getByTestId('ar-ask-motion');
    await expect(ask).toBeVisible({ timeout: 10_000 });
    await expect(ask).toContainText('แตะหน้าจอเพื่อเริ่ม');
    const timer = page.getByRole('timer');
    const before = await timer.innerText();
    await page.waitForTimeout(1500);
    expect(await timer.innerText()).toBe(before);

    await ask.click();
    await expect(ask).toBeHidden();
    await page.evaluate(turnPhone);
    const ticking = setInterval(() => void page.evaluate(turnPhone).catch(() => undefined), 200);
    try {
      await expect.poll(() => timer.innerText(), { timeout: 5000 }).not.toBe(before);
    } finally {
      clearInterval(ticking);
    }
    expect(await page.evaluate(() => (window as unknown as { __motionAsked: number }).__motionAsked)).toBe(2);
    await expect(page.getByTestId('lab-fallback')).toHaveCount(0);
  });
}
