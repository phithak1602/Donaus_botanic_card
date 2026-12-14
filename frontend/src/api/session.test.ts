import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import type { Me } from "@bcq/shared";
import { becomePlayer } from "./session";

const A = { id: 1, nickname: "A" } as Me;
const B = { id: 2, nickname: "B" } as Me;

describe("becomePlayer", () => {
  it("drops every answer of the previous player (cards, stats, GP, leaderboard) and keeps only the new player", () => {
    const qc = new QueryClient();
    qc.setQueryData(["me"], A);
    qc.setQueryData(["me", "stats"], { cards: 12 });
    qc.setQueryData(["cards", "collection", "current"], [1, 2, 3]);
    qc.setQueryData(["gp-ledger", 1], { rows: [] });
    becomePlayer(qc, B);
    expect(qc.getQueryData(["me"])).toEqual(B);
    expect(qc.getQueryState(["me", "stats"])).toBeUndefined();
    expect(qc.getQueryState(["cards", "collection", "current"])).toBeUndefined();
    expect(qc.getQueryState(["gp-ledger", 1])).toBeUndefined();
  });

  it("tells a page already watching the signed-in player about the switch, so the home-screen sign-in code is renewed for the new player", () => {
    const qc = new QueryClient();
    qc.setQueryData(["me"], A);
    const seen: (number | null)[] = [];
    const watch = new QueryObserver<Me | null>(qc, { queryKey: ["me"], enabled: false });
    const stop = watch.subscribe((r) => seen.push(r.data?.id ?? null));
    becomePlayer(qc, B);
    becomePlayer(qc, null);
    stop();
    expect(seen).toEqual([2, null]);
  });
});
