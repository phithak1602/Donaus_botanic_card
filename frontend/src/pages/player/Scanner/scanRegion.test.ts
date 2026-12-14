import { describe, expect, it } from "vitest";
import { frameCrop, nearestToCentre } from "./scanRegion";

const screen = { left: 0, top: 0, width: 390, height: 844 };

describe("frameCrop", () => {
  it("maps the frame to the same pixels when the video is shown at its own size", () => {
    expect(frameCrop(390, 844, screen, { left: 70, top: 300, width: 250, height: 250 }, 0)).toEqual({ x: 70, y: 300, w: 250, h: 250 });
  });

  it("undoes object-fit cover: a landscape 1280x720 camera filling a portrait screen is cropped at the sides", () => {
    const crop = frameCrop(1280, 720, screen, { left: 70, top: 297, width: 250, height: 250 }, 0)!;
    const scale = 844 / 720;
    const hidden = (1280 * scale - 390) / 2;
    expect(crop.x).toBe(Math.round((70 + hidden) / scale));
    expect(crop.w).toBe(Math.round(250 / scale));
    expect(crop.y).toBe(Math.round(297 / scale));
  });

  it("adds a margin around the frame, but never past the edge of the picture", () => {
    expect(frameCrop(390, 844, screen, { left: 70, top: 300, width: 250, height: 250 }, 0.1)).toEqual({ x: 45, y: 275, w: 300, h: 300 });
    expect(frameCrop(390, 844, screen, { left: 0, top: 0, width: 250, height: 250 }, 0.1)).toEqual({ x: 0, y: 0, w: 275, h: 275 });
  });

  it("gives up (decode the whole picture) when the video has no size yet or the frame is off the picture", () => {
    expect(frameCrop(0, 0, screen, { left: 70, top: 300, width: 250, height: 250 })).toBeNull();
    expect(frameCrop(390, 844, screen, { left: 70, top: 300, width: 0, height: 0 })).toBeNull();
    expect(frameCrop(390, 844, screen, { left: 900, top: 300, width: 250, height: 250 }, 0)).toBeNull();
  });
});

describe("nearestToCentre", () => {
  it("picks the code closest to the middle of the frame, not the first one the detector lists", () => {
    const edge = { rawValue: "BCQ:S:5:x", boundingBox: { x: 0, y: 0, width: 60, height: 60 } };
    const middle = { rawValue: "BCQ:S:3:x", boundingBox: { x: 110, y: 110, width: 80, height: 80 } };
    expect(nearestToCentre([edge, middle], 300, 300)).toBe(middle);
  });

  it("still returns a code when the detector gives no boxes", () => {
    const only = { rawValue: "BCQ:S:3:x" };
    expect(nearestToCentre([only], 300, 300)).toBe(only);
    expect(nearestToCentre([], 300, 300)).toBeUndefined();
  });
});
