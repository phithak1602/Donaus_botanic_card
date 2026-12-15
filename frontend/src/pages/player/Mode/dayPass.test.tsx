import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicSettings } from "@bcq/shared";
import { DEFAULT_SETTINGS, maxAtkByMode } from "@bcq/shared";

vi.mock("@/api/client", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/api/client")>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        throw new Error(`unexpected GET ${path}`);
      }),
    },
  };
});

const { default: Mode } = await import("./index");

function publicSettings(free: boolean): PublicSettings {
  const s = DEFAULT_SETTINGS;
  return {
    prices: s.prices,
    group_sizes: s.group_sizes,
    atk_table: s.atk_table,
    gp_rate: s.gp_rate,
    redeem: s.redeem,
    languages: s.languages,
    park_hours: s.park_hours,
    replays_per_day: s.replays_per_day,
    duel: s.duel,
    checkin_token_minutes: s.checkin_token_minutes,
    max_atk: maxAtkByMode(s.atk_table),
    gp_sources: { quiz: 20, checkin: 20, scan: 5, duel_win: 10, duel_daily_cap: 30 },
    free_play: free,
    play_zone: null,
  };
}

function renderMode(settings: PublicSettings | undefined) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
  qc.setQueryData(["me"], null);
  if (settings) qc.setQueryData(["settings", "public"], settings);
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/start/mode"]}>
        <Mode />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => sessionStorage.clear());
afterEach(cleanup);

describe("Mode: one purchase is a day pass", () => {
  it("paid play: the day pass line and the prices", () => {
    renderMode(publicSettings(false));
    const line = screen.getByTestId("mode-day-pass");
    expect(line.textContent).toBe("mode_day_pass_note");
    expect(line.style.visibility).toBe("visible");
    expect(screen.queryAllByText("mode_free")).toHaveLength(0);
    expect(screen.getAllByText("mode_price_person").length).toBeGreaterThan(0);
  });

  it("free play: the free day pass line, and every price reads free", () => {
    renderMode(publicSettings(true));
    expect(screen.getByTestId("mode-day-pass").textContent).toBe("mode_day_pass_note_free");
    expect(screen.queryAllByText("mode_price_person")).toHaveLength(0);
    expect(screen.queryAllByText("mode_price")).toHaveLength(0);
    expect(screen.getAllByText("mode_free")).toHaveLength(4);
  });

  it("before the settings arrive the line keeps its space but is hidden", () => {
    renderMode(undefined);
    expect(screen.getByTestId("mode-day-pass").style.visibility).toBe("hidden");
  });
});
