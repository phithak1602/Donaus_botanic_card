import { describe, expect, it } from "vitest";
import { bronze, forestGroundLitBelow, habitatDry, habitatNone, habitatWater, tierHeritage, tierRare, tierSeedling, cream, creamA, dangerButton, forest, forestA, gold, goldA, goldButton, goldRim, goldRimInner, iconTile, inputField, inputFocusOutline, inputFocusOutlineOnForest, leaf, lime, listRow, primaryButton, purple, qrWhite, secondaryButton, silver, withAlpha } from "./themeA";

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

  it("listRow border uses the gold constant", () => {
    expect(listRow.border).toBe(`3px solid ${gold}`);
  });

  it("inputField is touch sized and at least 16px", () => {
    expect(Number(inputField.minHeight)).toBeGreaterThanOrEqual(52);
    expect(inputField.fontSize).toBe(16);
  });

  it("inputFocusOutlineOnForest is a gold outline with no border keys", () => {
    expect(inputFocusOutlineOnForest.outline).toBe(`3px solid ${gold}`);
    expect(Object.keys(inputFocusOutlineOnForest).filter((k) => k.startsWith("border"))).toEqual([]);
  });

  it("inputFocusOutline uses outline only, no border keys", () => {
    expect(inputFocusOutline.outline).toBeDefined();
    expect(Object.keys(inputFocusOutline).filter((k) => k.startsWith("border"))).toEqual([]);
  });

  it("all buttons share height and radius", () => {
    expect(secondaryButton.height).toBe(primaryButton.height);
    expect(secondaryButton.borderRadius).toBe(primaryButton.borderRadius);
    expect(dangerButton.height).toBe(primaryButton.height);
    expect(dangerButton.borderRadius).toBe(primaryButton.borderRadius);
    expect(goldButton.height).toBe(primaryButton.height);
    expect(goldButton.borderRadius).toBe(primaryButton.borderRadius);
    expect(goldButton.fontWeight).toBe(primaryButton.fontWeight);
    expect(goldButton.background).toBe(gold);
    expect(goldButton.color).toBe(forest);
  });

  it("rank medal colours are fixed", () => {
    expect(silver).toBe("#D4D8DC");
    expect(bronze).toBe("#D9A777");
  });

  it("qrWhite is pure white for QR backgrounds", () => {
    expect(qrWhite).toBe("#FFFFFF");
  });

  it("forestGroundLitBelow is forest lit from the bottom edge", () => {
    expect(forestGroundLitBelow.background).toBe(`radial-gradient(120% 60% at 50% 100%, ${leaf} 0%, ${forest} 70%)`);
  });

  it("habitat and tier colours of the duel hand are fixed", () => {
    expect([habitatWater, habitatDry, habitatNone]).toEqual(["#1F6F9E", "#B4452F", "#5F6F65"]);
    expect([tierSeedling, tierRare, tierHeritage]).toEqual(["#C9B07E", "#5FA8D3", "#8B5FBF"]);
  });
});
