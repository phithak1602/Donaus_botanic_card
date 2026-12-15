import { describe, expect, it } from "vitest";
import { cream, creamA, forest, forestA, gold, goldA, goldRim, goldRimInner, iconTile, leaf, lime, listRow, purple, withAlpha } from "./themeA";

describe("themeA helpers", () => {
  it("inner radius is outer minus 4 and never negative", () => {
    expect(goldRimInner(28).borderRadius).toBe(24);
    expect(goldRimInner(2).borderRadius).toBe(0);
    expect(goldRim(28).padding).toBe(4);
  });

  it("withAlpha converts hex to rgba", () => {
    expect(withAlpha("#FFF9E6", 0.8)).toBe("rgba(255, 249, 230, 0.8)");
    expect(withAlpha("#fff", 0.5)).toBe("rgba(255, 255, 255, 0.5)");
  });

  it("named alpha helpers use their palette colour", () => {
    expect(creamA(0.6)).toBe(withAlpha(cream, 0.6));
    expect(goldA(0.45)).toBe("rgba(251, 210, 74, 0.45)");
    expect(forestA(0.3)).toBe(withAlpha(forest, 0.3));
    expect(gold).toBe("#FBD24A");
  });

  it("iconTile is a 40px square with readable glyph colour", () => {
    expect(iconTile(leaf)).toMatchObject({ width: 40, height: 40, borderRadius: 12, background: leaf, color: cream });
    expect(iconTile(purple).color).toBe(forest);
    expect(iconTile(lime).color).toBe(forest);
  });

  it("listRow keeps the 3px gold border", () => {
    expect(listRow.border).toBe("3px solid #FBD24A");
  });
});
