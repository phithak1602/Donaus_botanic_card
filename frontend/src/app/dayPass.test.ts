import { describe, expect, it } from "vitest";
import { bangkokHm, passEndLabel } from "./dayPass";

describe("day pass end on the home page", () => {
  it("a run that ends at midnight Bangkok (17:00 UTC) says midnight", () => {
    expect(passEndLabel("2026-12-15T17:00:00.000Z")).toEqual({ key: "main_day_pass_midnight" });
  });

  it("a run that ends at park close shows the Bangkok time", () => {
    expect(passEndLabel("2026-12-15T09:30:00.000Z")).toEqual({ key: "main_day_pass_until_t", time: "16:30" });
    expect(bangkokHm("2026-12-15T09:30:00.000Z")).toBe("16:30");
  });

  it("no or bad time falls back to midnight", () => {
    expect(passEndLabel(null)).toEqual({ key: "main_day_pass_midnight" });
    expect(passEndLabel("not a date")).toEqual({ key: "main_day_pass_midnight" });
  });
});
