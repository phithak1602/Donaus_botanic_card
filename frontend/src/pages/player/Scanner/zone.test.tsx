import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlayZone } from "@bcq/shared";

const post = vi.fn(async (_path: string, _body?: unknown): Promise<unknown> => ({ kind: "station", station_id: 3, token: "t", expires_at: "", plays_left: 3, gp_awarded: 20 }));

vi.mock("@/api/client", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/api/client")>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        throw new Error(`unexpected GET ${path}`);
      }),
      post: (path: string, body?: unknown) => post(path, body),
    },
  };
});

const { ApiError } = await import("@/api/client");
const { checkinErrorRoute, locationErrorRoute } = await import("./route");
const { useScanSubmit } = await import("./useScanSubmit");
const { default: Status } = await import("../Status/index");

const ZONE: PlayZone = { enabled: true, south: 18.886315, west: 98.8611, north: 18.888385, east: 98.86285, margin_m: 50 };
const QR = "BCQ:S:3:abcdefghijklmnop";

type GeoOk = (p: { coords: { latitude: number; longitude: number; accuracy: number } }) => void;
type GeoErr = (e: { code: number; PERMISSION_DENIED: number }) => void;
const getCurrentPosition = vi.fn<(ok: GeoOk, err: GeoErr) => void>();

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

function Scan() {
  const { submit } = useScanSubmit();
  return (
    <button type="button" onClick={() => submit(QR)}>
      scan
    </button>
  );
}

function renderScan(zone: PlayZone | null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
  qc.setQueryData(["settings", "public"], { play_zone: zone, checkin_token_minutes: 30 });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/scan"]}>
        <Routes>
          <Route path="/scan" element={<Scan />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  post.mockClear();
  getCurrentPosition.mockReset();
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition } });
});
afterEach(cleanup);

describe("check-in error pages for the play zone", () => {
  it("routes OUT_OF_ZONE and LOCATION_REQUIRED to their pages, keeping the station for the retry", () => {
    expect(checkinErrorRoute(new ApiError("OUT_OF_ZONE", 403), 5)).toBe("/err/out-of-zone?station=5");
    expect(checkinErrorRoute(new ApiError("LOCATION_REQUIRED", 400), 5)).toBe("/err/location-unavailable?station=5");
    expect(checkinErrorRoute(new ApiError("OUT_OF_ZONE", 403))).toBe("/err/out-of-zone");
    expect(locationErrorRoute("denied", 2)).toBe("/err/location-denied?station=2");
  });

  it("the out-of-zone page tells the player to go to the greenhouses and scan again", () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/err/out-of-zone?station=4"]}>
          <Routes>
            <Route path="/err/:kind" element={<Status />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByRole("heading").textContent).toBe("erroutofzone_h");
    expect(screen.getByText("erroutofzone_s")).toBeTruthy();
    expect(screen.getByRole("link", { name: "erroutofzone_p" }).getAttribute("href")).toBe("/map");
    expect(screen.getByRole("link", { name: "errqr_scan_again" }).getAttribute("href")).toBe("/scan?station=4");
  });
});

describe("scanning a station QR inside the play zone", () => {
  it("sends the position with the QR", async () => {
    getCurrentPosition.mockImplementation((ok) => ok({ coords: { latitude: 18.8873, longitude: 98.862, accuracy: 12 } }));
    renderScan(ZONE);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "scan" }));
    });
    expect(post).toHaveBeenCalledWith("/checkins", { qr: QR, lat: 18.8873, lng: 98.862, accuracy: 12 });
  });

  it("location refused: the how-to-allow page, nothing sent", async () => {
    getCurrentPosition.mockImplementation((_ok, err) => err({ code: 1, PERMISSION_DENIED: 1 }));
    renderScan(ZONE);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "scan" }));
    });
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByTestId("where").textContent).toBe("/err/location-denied?station=3");
  });

  it("no fix in time: the try-again page", async () => {
    getCurrentPosition.mockImplementation((_ok, err) => err({ code: 3, PERMISSION_DENIED: 1 }));
    renderScan(ZONE);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "scan" }));
    });
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByTestId("where").textContent).toBe("/err/location-unavailable?station=3");
  });

  it("the server says outside: the out-of-zone page", async () => {
    getCurrentPosition.mockImplementation((ok) => ok({ coords: { latitude: 18.9, longitude: 98.86, accuracy: 10 } }));
    post.mockRejectedValueOnce(new ApiError("OUT_OF_ZONE", 403));
    renderScan(ZONE);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "scan" }));
    });
    expect(screen.getByTestId("where").textContent).toBe("/err/out-of-zone?station=3");
  });

  it("zone switched off: no position asked for", async () => {
    renderScan({ ...ZONE, enabled: false });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "scan" }));
    });
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(post).toHaveBeenCalledWith("/checkins", { qr: QR });
  });
});
