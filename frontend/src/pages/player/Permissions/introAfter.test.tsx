import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Permissions from "./index";

const blocked = () => Promise.reject(new DOMException("blocked", "NotAllowedError"));
let plays: Array<() => Promise<void>> = [];

beforeEach(() => {
  plays = [];
  vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockReturnValue("probably");
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    const next = plays.shift();
    if (next) return next();
    queueMicrotask(() => this.dispatchEvent(new Event("playing")));
    return Promise.resolve();
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

function open() {
  render(
    <MemoryRouter initialEntries={["/permissions"]}>
      <Routes>
        <Route path="/permissions" element={<Permissions />} />
        <Route path="/map" element={<p>MAP</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function goToMap() {
  const link = screen.getAllByText("permissions_to_the_map").at(-1);
  if (!link) throw new Error("no map link");
  await act(async () => {
    fireEvent.click(link);
  });
}

const video = () => {
  const v = screen.getByTestId("intro").querySelector("video");
  if (!v) throw new Error("no video");
  return v;
};

describe("opening video after the permissions", () => {
  it("plays by itself with sound, then the skip button opens the map", async () => {
    open();
    await goToMap();
    expect(screen.getByTestId("intro").getAttribute("data-phase")).toBe("playing");
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
    expect(video().muted).toBe(false);
    expect(screen.queryByTestId("intro-start")).toBeNull();
    expect(screen.queryByTestId("intro-unmute")).toBeNull();
    fireEvent.click(screen.getByTestId("intro-skip"));
    expect(screen.getByText("MAP")).toBeTruthy();
  });

  it("plays muted with a tap-for-sound button when the browser blocks sound", async () => {
    plays = [blocked];
    open();
    await goToMap();
    expect(video().muted).toBe(true);
    const unmute = screen.getByTestId("intro-unmute");
    expect(unmute.textContent).toContain("intro_tap_for_sound");
    fireEvent.click(unmute);
    expect(video().muted).toBe(false);
    expect(screen.queryByTestId("intro-unmute")).toBeNull();
  });

  it("asks for a tap when the browser blocks playing altogether", async () => {
    plays = [blocked, blocked];
    open();
    await goToMap();
    expect(screen.getByTestId("intro-start")).toBeTruthy();
    expect(screen.getByTestId("intro").getAttribute("data-phase")).toBe("ready");
  });

  it("ends on the map when the video finishes", async () => {
    open();
    await goToMap();
    fireEvent(video(), new Event("ended"));
    expect(screen.getByText("MAP")).toBeTruthy();
  });

  it("goes straight to the map on a browser that cannot play mp4", async () => {
    vi.mocked(HTMLMediaElement.prototype.canPlayType).mockReturnValue("");
    open();
    await goToMap();
    expect(screen.queryByTestId("intro")).toBeNull();
    expect(screen.getByText("MAP")).toBeTruthy();
  });
});
