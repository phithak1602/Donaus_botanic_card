import { describe, expect, it } from "vitest";
import { loadChineseFont } from "./zhFont";

describe("loadChineseFont", () => {
  it("loads the Chinese font stylesheet once, however many times the language switches to zh", async () => {
    const first = loadChineseFont();
    const second = loadChineseFont();
    expect(second).toBe(first);
    await expect(first).resolves.toBeUndefined();
    expect(loadChineseFont()).toBe(first);
  });
});
