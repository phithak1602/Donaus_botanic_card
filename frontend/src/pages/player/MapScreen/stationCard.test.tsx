import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import type { StationView } from "@bcq/shared";
import { StationCard } from "./StationCard";
import { STATION_GEO } from "./mapGeo";
import type { MapStation } from "./stations";

const view: StationView = { id: 8, name: { th: "เรือนแปด" }, lat: STATION_GEO[8].lat, lng: STATION_GEO[8].lng, active: true, closed_reason: null, game: "pitcher", fallback_game: "fb_quiz", force_fallback: false, mascot: "pruk", plant: { id: 8, name: { th: "ต้นไม้" }, scientific: "x", art: null }};
const station: MapStation = { id: 8, view, state: "locked", closed: false };

function show(arrived: boolean) {
  return render(
    <MemoryRouter>
      <StationCard s={station} lang="th" distance={6} bearing={0} onClose={() => undefined} arrived={arrived} />
    </MemoryRouter>,
  );
}

const scanLink = () => {
  const link = [...document.querySelectorAll<HTMLAnchorElement>("a")].find((a) => a.getAttribute("href")?.includes("station=8"));
  if (!link) throw new Error("no scan link");
  return link;
};

afterEach(cleanup);

describe("station popup when the player arrives", () => {
  it("tells the player to scan the sign of the station they reached", () => {
    show(true);
    const line = screen.getByTestId("station-arrived");
    expect(line.getAttribute("role")).toBe("status");
    expect(line.textContent).toBe("mapscreen_arrived");
    expect(scanLink().getAttribute("href")).toContain("station=8");
  });

  it("shows no arrival line when the player opened it from afar", () => {
    show(false);
    expect(screen.queryByTestId("station-arrived")).toBeNull();
  });

  it("has no simulated scan button unless one is handed to it", () => {
    show(true);
    expect(screen.queryByTestId("mock-scan")).toBeNull();
  });

  it("keeps the scan button still instead of pulsing", () => {
    show(true);
    expect(scanLink().style.animation).toBe("");
  });
});
