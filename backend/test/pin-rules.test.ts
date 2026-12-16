import { describe, expect, it } from "vitest";
import { assertStrongPin, ipLock, isWeakPin } from "../src/modules/auth/pin";
import { AppError } from "../src/lib/errors";

describe("PIN rules", () => {
  it("rejects repeated and sequential PINs", () => {
    for (const p of ["000000", "111111", "999999", "123456", "654321", "012345", "987654", "345678"]) {
      expect(isWeakPin(p), p).toBe(true);
    }
  });

  it("accepts PINs that are not a run or a repeat", () => {
    for (const p of ["135790", "482100", "112233", "890123", "482913"]) {
      expect(isWeakPin(p), p).toBe(false);
    }
  });

  it("assertStrongPin throws PIN_WEAK for a weak PIN", () => {
    let err: unknown = null;
    try {
      assertStrongPin("123456");
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(AppError);
    expect((err as AppError).code).toBe("PIN_WEAK");
    expect(() => assertStrongPin("482913")).not.toThrow();
  });
});

describe("phone + IP lock", () => {
  it("locks a phone and IP pair after 5 failures for 15 minutes, other IPs stay open", () => {
    ipLock.clear();
    const t0 = new Date("2027-01-15T03:00:00Z");
    for (let i = 0; i < 5; i++) {
      expect(ipLock.lockedUntil("0812345678", "1.1.1.1", t0)).toBeNull();
      ipLock.fail("0812345678", "1.1.1.1", t0);
    }
    expect(ipLock.lockedUntil("0812345678", "1.1.1.1", t0)).not.toBeNull();
    expect(ipLock.lockedUntil("0812345678", "2.2.2.2", t0)).toBeNull();
    const later = new Date(t0.getTime() + 16 * 60_000);
    expect(ipLock.lockedUntil("0812345678", "1.1.1.1", later)).toBeNull();
  });

  it("forgets failures older than the 15 minute window", () => {
    ipLock.clear();
    const t0 = new Date("2027-01-15T03:00:00Z");
    for (let i = 0; i < 4; i++) ipLock.fail("0812345678", "1.1.1.1", t0);
    const later = new Date(t0.getTime() + 16 * 60_000);
    ipLock.fail("0812345678", "1.1.1.1", later);
    expect(ipLock.lockedUntil("0812345678", "1.1.1.1", later)).toBeNull();
  });

  it("clearPhone removes every lock of that phone", () => {
    ipLock.clear();
    const t0 = new Date("2027-01-15T03:00:00Z");
    for (let i = 0; i < 5; i++) ipLock.fail("0812345678", "1.1.1.1", t0);
    ipLock.clearPhone("0812345678");
    expect(ipLock.lockedUntil("0812345678", "1.1.1.1", t0)).toBeNull();
  });
});
