import { describe, expect, it } from "vitest";
import { loadConfig, mockScanAllowed, testShortcuts } from "../src/config";
import { AppError } from "../src/lib/errors";
import { checkPlayZone } from "../src/modules/checkins/service";

const ZONE = { enabled: true, south: 18.886315, west: 98.8611, north: 18.888385, east: 98.86285, margin_m: 50 };

function codeOf(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    return e instanceof AppError ? `${e.status} ${e.code}` : "other";
  }
}

describe("mock station scans vs the on-screen OTP (owner, 2026-12-15)", () => {
  const base = loadConfig(process.env);

  it("development and tests: both on with the mock SMS", () => {
    for (const NODE_ENV of ["development", "test"] as const) {
      expect(mockScanAllowed({ ...base, NODE_ENV })).toBe(true);
      expect(testShortcuts({ ...base, NODE_ENV, SMS_PROVIDER: "mock" })).toBe(true);
    }
  });

  it("production with TEST_MODE: the OTP stays, the mock scans are off", () => {
    const c = { ...base, NODE_ENV: "production" as const, TEST_MODE: true, SMS_PROVIDER: "mock" as const };
    expect(testShortcuts(c)).toBe(true);
    expect(mockScanAllowed(c)).toBe(false);
  });

  it("production without TEST_MODE: both off", () => {
    const c = { ...base, NODE_ENV: "production" as const, TEST_MODE: false, SMS_PROVIDER: "mock" as const };
    expect(testShortcuts(c)).toBe(false);
    expect(mockScanAllowed(c)).toBe(false);
  });
});

describe("checkPlayZone", () => {
  it("does nothing when the zone is off or missing", () => {
    const none = { lat: null, lng: null, accuracy: null };
    expect(codeOf(() => checkPlayZone({}, none))).toBeNull();
    expect(codeOf(() => checkPlayZone({ play_zone: { ...ZONE, enabled: false } }, none))).toBeNull();
  });

  it("needs a position when the zone is on", () => {
    expect(codeOf(() => checkPlayZone({ play_zone: ZONE }, { lat: null, lng: null, accuracy: null }))).toBe("400 LOCATION_REQUIRED");
    expect(codeOf(() => checkPlayZone({ play_zone: ZONE }, { lat: 18.8873, lng: null, accuracy: 5 }))).toBe("400 LOCATION_REQUIRED");
  });

  it("passes inside and refuses outside with 403", () => {
    expect(codeOf(() => checkPlayZone({ play_zone: ZONE }, { lat: 18.8873, lng: 98.862, accuracy: 20 }))).toBeNull();
    expect(codeOf(() => checkPlayZone({ play_zone: ZONE }, { lat: 18.8955, lng: 98.8611, accuracy: 10 }))).toBe("403 OUT_OF_ZONE");
  });
});

describe("admin settings keep the free play flag", () => {
  it("the payment row may carry free_play, but only as true or false", async () => {
    const { validateSetting } = await import("../src/modules/admin-finance/settings");
    const old = { promptpay_qr_minutes: 10, card_pending_minutes: 30, free_play: true };
    expect(validateSetting("payment", old, { promptpay_qr_minutes: 15, card_pending_minutes: 30, free_play: true })).toEqual([]);
    expect(validateSetting("payment", old, { promptpay_qr_minutes: 15, card_pending_minutes: 30 })).toEqual([]);
    expect(validateSetting("payment", old, { promptpay_qr_minutes: 15, card_pending_minutes: 30, free_play: "yes" }).length).toBeGreaterThan(0);
  });
});
