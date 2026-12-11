import { expect, test, type Page } from '@playwright/test';

const MAP = '/map?fixture=design&lang=th';

const turn = (
  page: Page,
  type: string,
  fields: { alpha?: number | null; absolute?: boolean; compass?: number },
  times = 1,
) =>
  page.evaluate(
    ({ type, fields, times }) => {
      for (let i = 0; i < times; i++) {
        const e = new DeviceOrientationEvent(type, {
          alpha: fields.alpha ?? null,
          beta: 80,
          gamma: 0,
          absolute: fields.absolute ?? false,
        });
        if (fields.compass != null) Object.defineProperty(e, 'webkitCompassHeading', { value: fields.compass });
        window.dispatchEvent(e);
      }
    },
    { type, fields, times },
  );

const shownHeading = async (page: Page) => Number(await page.getByTestId('map-heading').getAttribute('data-heading'));

test('Android: the cone by the player dot points the way the phone faces and follows a turn', async ({ page }) => {
  await page.goto(MAP);
  await expect(page.getByRole('img', { name: 'ตำแหน่งของคุณ' })).toBeVisible();
  await expect(page.getByTestId('map-heading')).toHaveCount(0);

  await turn(page, 'deviceorientationabsolute', { alpha: 90, absolute: true });
  await expect(page.getByTestId('map-heading')).toBeVisible();
  expect(await shownHeading(page)).toBe(270);

  await turn(page, 'deviceorientationabsolute', { alpha: 0, absolute: true }, 40);
  await expect.poll(() => shownHeading(page)).toBeGreaterThanOrEqual(358);
  await expect(page.getByTestId('map-compass-on')).toHaveCount(0);
});

test('a relative orientation without north draws no cone', async ({ page }) => {
  await page.goto(MAP);
  await expect(page.getByRole('img', { name: 'ตำแหน่งของคุณ' })).toBeVisible();
  await turn(page, 'deviceorientation', { alpha: 120, absolute: false }, 5);
  await page.waitForTimeout(300);
  await expect(page.getByTestId('map-heading')).toHaveCount(0);
});

test('iPhone: a button asks for the compass from a tap, then the cone shows the compass heading', async ({ page }) => {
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
  await page.goto(MAP);
  const ask = page.getByTestId('map-compass-on');
  await expect(ask).toBeVisible();
  await expect(ask).toContainText('แตะเพื่อดูว่าหันไปทางไหน');
  const box = await ask.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);

  await ask.click();
  await expect(ask).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __motionAsked: number }).__motionAsked)).toBe(1);

  await turn(page, 'deviceorientation', { alpha: 10, compass: 45 });
  await expect(page.getByTestId('map-heading')).toBeVisible();
  expect(await shownHeading(page)).toBe(45);
});

test('iPhone: a refused compass hides the button and the map keeps working', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { DeviceOrientationEvent: { requestPermission?: () => Promise<string> } };
    w.DeviceOrientationEvent.requestPermission = () => Promise.resolve('denied');
  });
  await page.goto(MAP);
  const ask = page.getByTestId('map-compass-on');
  await expect(ask).toBeVisible();
  await ask.click();
  await expect(ask).toHaveCount(0);
  await page.waitForTimeout(1200);
  await expect(ask).toHaveCount(0);
  await expect(page.getByTestId('map-heading')).toHaveCount(0);
  await page.getByRole('button', { name: /^สถานี 1 / }).click();
  await expect(page.getByRole('button', { name: /^สถานี 1 / })).toHaveAttribute('aria-pressed', 'true');
});
