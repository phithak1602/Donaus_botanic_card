import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";

const post = vi.fn(async (_path: string, _body?: unknown): Promise<unknown> => null);

vi.mock("@/api/client", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/api/client")>();
  return { ...real, api: { ...real.api, post: (path: string, body?: unknown) => post(path, body) } };
});

const { default: ChangePin } = await import("./ChangePin");

function renderSheet(hasPin = true) {
  const qc = new QueryClient();
  render(
    <QueryClientProvider client={qc}>
      <ChangePin hasPin={hasPin} onClose={() => undefined} />
    </QueryClientProvider>,
  );
}

function save(current: string | null, pin: string, confirm: string) {
  if (current !== null) fireEvent.change(screen.getByLabelText("profile_current_pin"), { target: { value: current } });
  fireEvent.change(screen.getByLabelText("pin_new_label"), { target: { value: pin } });
  fireEvent.change(screen.getByLabelText("pin_confirm_label"), { target: { value: confirm } });
  fireEvent.click(screen.getByRole("button", { name: "setpin_save" }));
}

beforeEach(() => post.mockReset());
afterEach(cleanup);

describe("Profile: change PIN", () => {
  it("posts the current and the new PIN to /me/pin and says it was saved", async () => {
    post.mockResolvedValueOnce(null);
    renderSheet();
    save("482913", "730591", "730591");
    await waitFor(() => expect(post).toHaveBeenCalledWith("/me/pin", { current_pin: "482913", pin: "730591" }));
    expect(await screen.findByText("profile_pin_saved")).toBeTruthy();
  });

  it("a wrong current PIN shows the error", async () => {
    post.mockRejectedValueOnce(new ApiError("PIN_INVALID", 400));
    renderSheet();
    save("905172", "730591", "730591");
    expect(await screen.findByText("login_err_pin_invalid")).toBeTruthy();
  });

  it("different new PINs: no request", async () => {
    renderSheet();
    save("482913", "730591", "730592");
    expect(await screen.findByText("pin_err_mismatch")).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });

  it("an account without a PIN is not asked for the current one", async () => {
    post.mockResolvedValueOnce(null);
    renderSheet(false);
    expect(screen.queryByLabelText("profile_current_pin")).toBeNull();
    save(null, "730591", "730591");
    await waitFor(() => expect(post).toHaveBeenCalledWith("/me/pin", { pin: "730591" }));
  });
});
