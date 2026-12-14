import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("./client", async (importOriginal) => {
  const real = await importOriginal<typeof import("./client")>();
  return {
    ...real,
    api: {
      ...real.api,
      post: vi.fn(async () => ({ kind: "station", station_id: 3, token: "t".repeat(43), expires_at: new Date(Date.now() + 1_800_000).toISOString(), plays_left: 3, gp_awarded: 0 })),
    },
  };
});

const { useCheckin } = await import("./walk");

describe("useCheckin", () => {
  it("drops the scanned station's cached brief, so the station page shows the new check-in instead of an old or expired one", async () => {
    const qc = new QueryClient();
    qc.setQueryData(["brief", 3], { progress: { checkin: null } });
    qc.setQueryData(["brief", 5], { progress: { checkin: null } });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    const { result } = renderHook(() => useCheckin(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync("BCQ:S:3:abc");
    });
    expect(qc.getQueryState(["brief", 3])).toBeUndefined();
    expect(qc.getQueryData(["brief", 5])).toEqual({ progress: { checkin: null } });
  });
});
