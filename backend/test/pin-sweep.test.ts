import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePool, exec, getPool, one } from "../src/db";
import { listJobs } from "../src/jobs";
import { sweepOrphanPins } from "../src/jobs/sweep-orphan-pins";
import { addMinutes, now } from "../src/lib/time";
import { insertUser, newPhone, resetPlayerData, setPhonePin } from "./helpers";

beforeAll(resetPlayerData);
afterAll(() => closePool());

const rowOf = (phone: string) => one<{ phone: string }>(getPool(), "SELECT phone FROM phone_pins WHERE phone = ?", [phone]);

async function pinAged(phone: string, hours: number) {
  await setPhonePin(phone);
  await exec(getPool(), "UPDATE phone_pins SET updated_at = ? WHERE phone = ?", [addMinutes(now(), -hours * 60), phone]);
}

describe("sweepOrphanPins", () => {
  it("removes a PIN row with no player older than 24 hours, keeps a fresh one and one that has a player", async () => {
    const stale = newPhone();
    const fresh = newPhone();
    const played = newPhone();
    await pinAged(stale, 25);
    await pinAged(fresh, 2);
    await insertUser(played, "ยังเล่นอยู่");
    await pinAged(played, 72);
    expect(await sweepOrphanPins(getPool(), now())).toBeGreaterThanOrEqual(1);
    expect(await rowOf(stale)).toBeNull();
    expect(await rowOf(fresh)).not.toBeNull();
    expect(await rowOf(played)).not.toBeNull();
  });

  it("runs as a scheduled job", () => {
    expect(listJobs().map((j) => j.name)).toContain("sweep-orphan-pins");
  });
});
