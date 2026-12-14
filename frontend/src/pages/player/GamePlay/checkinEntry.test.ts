import { describe, expect, it } from "vitest";
import { enterCheckin } from "./checkinEntry";

const now = Date.parse("2026-12-14T08:00:00Z");
const later = "2026-12-14T08:10:00Z";
const earlier = "2026-12-14T07:59:00Z";

describe("enterCheckin", () => {
  it("lets the player in with a live check-in", () => {
    expect(enterCheckin(null, "tok", later, now)).toEqual({ kind: "play", token: "tok" });
  });

  it("sends a player without a check-in to the scanner, and one whose check-in ran out to the expired page", () => {
    expect(enterCheckin(null, null, null, now)).toEqual({ kind: "scan" });
    expect(enterCheckin(null, "tok", earlier, now)).toEqual({ kind: "expired" });
  });

  it("keeps a game that already started running when the check-in runs out or a refetch drops it mid-game", () => {
    expect(enterCheckin("tok", null, null, now)).toEqual({ kind: "play", token: "tok" });
    expect(enterCheckin("tok", "tok", earlier, now)).toEqual({ kind: "play", token: "tok" });
  });
});
