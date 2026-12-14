import { expect, test, type Page } from "@playwright/test";
import QRCode from "qrcode";

const AIMED = 3;
const BESIDE = 5;

async function fakeCamera(page: Page, aimed: string, beside: string | null, at: { x: number; y: number }, zoom = 0.7) {
  await page.addInitScript(
    ({ aimed, beside, at, zoom }) => {
      const canvas = document.createElement("canvas");
      canvas.width = 390;
      canvas.height = 844;
      const ctx = canvas.getContext("2d")!;
      const load = (src: string) => {
        const img = new Image();
        img.src = src;
        return img;
      };
      const imgAimed = load(aimed);
      const imgBeside = beside ? load(beside) : null;
      const draw = () => {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const frame = document.querySelector('[role="img"][aria-label="กรอบสแกน"]')?.getBoundingClientRect();
        if (frame && imgAimed.complete) {
          const size = frame.width * zoom;
          ctx.drawImage(imgAimed, frame.left + (frame.width - size) / 2, frame.top + (frame.height - size) / 2, size, size);
          if (imgBeside?.complete) ctx.drawImage(imgBeside, at.x, at.y, size, size);
        }
        requestAnimationFrame(draw);
      };
      draw();
      const stream = canvas.captureStream(15);
      Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: {
          getUserMedia: async () => stream,
          enumerateDevices: async () => [{ kind: "videoinput", deviceId: "fake", label: "fake", groupId: "" }],
        },
      });
    },
    { aimed, beside, at, zoom },
  );
}

for (const at of [{ x: 4, y: 4 }, { x: 200, y: 4 }, { x: 4, y: 560 }, { x: 200, y: 560 }]) {
  test(`the scanner opens the station whose QR is inside the frame, not one beside it at ${at.x},${at.y}`, async ({ page }) => {
    const aimed = await QRCode.toDataURL(`BCQ:S:${AIMED}:aimedaimedaimed0`, { margin: 2, width: 300 });
    const beside = await QRCode.toDataURL(`BCQ:S:${BESIDE}:besidebesidebes0`, { margin: 2, width: 300 });
    await fakeCamera(page, aimed, beside, at);
    await page.goto("/scan?fixture=design&lang=th");
    await page.waitForURL(/\/station\/\d+/, { timeout: 15_000 });
    expect(new URL(page.url()).pathname).toBe(`/station/${AIMED}`);
  });
}

test("a QR held close, a little bigger than the frame, still reads", async ({ page }) => {
  const aimed = await QRCode.toDataURL(`BCQ:S:${AIMED}:aimedaimedaimed0`, { margin: 2, width: 300 });
  await fakeCamera(page, aimed, null, { x: 0, y: 0 }, 1.3);
  await page.goto("/scan?fixture=design&lang=th");
  await page.waitForURL(/\/station\/\d+/, { timeout: 15_000 });
  expect(new URL(page.url()).pathname).toBe(`/station/${AIMED}`);
});
