import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import OtherStationNotice from "./OtherStationNotice";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("notice after scanning a different station than the one chosen", () => {
  it("says which sign was scanned and which station had been chosen", () => {
    render(<OtherStationNotice scanned={2} chosen={1} />);
    const notice = screen.getByRole("status");
    expect(notice.textContent).toContain("station_other_scanned_h");
    expect(notice.textContent).toContain("station_other_scanned_s");
  });

  it("closes from its close button", () => {
    render(<OtherStationNotice scanned={2} chosen={1} />);
    fireEvent.click(screen.getByRole("button", { name: "common_close" }));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("goes away by itself after a few seconds", () => {
    vi.useFakeTimers();
    render(<OtherStationNotice scanned={2} chosen={1} />);
    act(() => {
      vi.advanceTimersByTime(7999);
    });
    expect(screen.queryByRole("status")).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByRole("status")).toBeNull();
  });
});
