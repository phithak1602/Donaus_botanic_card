import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import HowTo from "./index";

afterEach(() => {
  cleanup();
});

function open() {
  render(
    <MemoryRouter initialEntries={["/howto"]}>
      <Routes>
        <Route path="/howto" element={<HowTo />} />
        <Route path="/" element={<p>HOME</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("HowTo page", () => {
  it("shows the video with controls, a poster and no preload", () => {
    open();
    const video = screen.getByTestId("howto-video") as HTMLVideoElement;
    expect(video.getAttribute("src")).toMatch(/howto-th.*\.mp4/);
    expect(video.getAttribute("poster")).toMatch(/howto-th-poster.*\.webp/);
    expect(video.controls).toBe(true);
    expect(video.getAttribute("preload")).toBe("none");
    expect(video.hasAttribute("playsinline")).toBe(true);
  });

  it("start button goes to the home page", () => {
    open();
    fireEvent.click(screen.getByTestId("howto-start"));
    expect(screen.getByText("HOME")).toBeTruthy();
  });
});
