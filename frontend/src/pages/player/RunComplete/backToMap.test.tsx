import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { routes } from "@/api/fixtures/run";

vi.mock("@/api/client", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/api/client")>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        const m = /^\/me\/runs\/(\d+)\/summary/.exec(path);
        if (!m) throw new Error(`unexpected GET ${path}`);
        return routes[0][2]({ id: m[1] }, undefined, new URLSearchParams());
      }),
    },
  };
});

const { default: RunComplete } = await import("./index");

afterEach(cleanup);

describe("leaving the all-10 page", () => {
  it("has a button back to the map", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/run/complete?run=101"]}>
          <Routes>
            <Route path="/run/complete" element={<RunComplete />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const link = await screen.findByRole("link", { name: "common_back_to_map" });
    expect(link.getAttribute("href")).toBe("/map");
    expect(screen.queryByRole("link", { name: "runcomplete_discount" })).toBeNull();
  });
});
