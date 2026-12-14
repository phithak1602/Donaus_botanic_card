import { describe, expect, it } from "vitest";
import { FROM_MATCH_WAIT_MS, outcomeRedirect } from "./redirect";

describe("outcomeRedirect", () => {
  it("sends a player who opened the result of a running match back to the match", () => {
    expect(outcomeRedirect("playing", false, 1)).toBe("play");
  });

  it("keeps a player sent here by the match page waiting while the save finishes", () => {
    expect(outcomeRedirect("playing", true, 1)).toBeNull();
    expect(outcomeRedirect("playing", true, FROM_MATCH_WAIT_MS - 1)).toBeNull();
  });

  it("gives up and goes to the lobby when the match never leaves playing", () => {
    expect(outcomeRedirect("playing", true, FROM_MATCH_WAIT_MS)).toBe("lobby");
  });

  it("shows a finished or abandoned match", () => {
    expect(outcomeRedirect("finished", true, 1)).toBeNull();
    expect(outcomeRedirect("abandoned", false, 1)).toBeNull();
    expect(outcomeRedirect(undefined, false, 0)).toBeNull();
  });
});
