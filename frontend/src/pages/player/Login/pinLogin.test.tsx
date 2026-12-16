import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";

const post = vi.fn(async (_path: string, _body?: unknown): Promise<unknown> => ({ kind: "new", existing: 0 }));

vi.mock("@/api/client", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/api/client")>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        if (path === "/me/run/current") return { run: null, gp_balance: 0 };
        throw new Error(`unexpected GET ${path}`);
      }),
      post: (path: string, body?: unknown) => post(path, body),
    },
  };
});

const { default: Login } = await import("./index");

function renderLogin() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/set-pin" element={<p>set pin page</p>} />
          <Route path="/login/pick" element={<p>pick page</p>} />
          <Route path="/start/mode" element={<p>mode page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function fill(phone: string, pin: string) {
  fireEvent.change(screen.getByLabelText("common_phone"), { target: { value: phone } });
  fireEvent.change(screen.getByLabelText("pin_enter_label"), { target: { value: pin } });
  fireEvent.click(screen.getByRole("button", { name: "login_signin" }));
}

beforeEach(() => {
  post.mockReset();
  sessionStorage.clear();
});
afterEach(cleanup);

describe("Login with phone + PIN", () => {
  it("sends phone and PIN to /auth/pin/verify with intent login", async () => {
    post.mockResolvedValueOnce({ kind: "new", existing: 0 });
    renderLogin();
    fill("081-234-4521", "482913");
    await waitFor(() => expect(post).toHaveBeenCalledWith("/auth/pin/verify", { phone: "0812344521", pin: "482913", intent: "login" }));
  });

  it("a wrong PIN shows the message in the reserved slot, without moving the button", async () => {
    post.mockRejectedValueOnce(new ApiError("PIN_INVALID", 400));
    renderLogin();
    const alert = screen.getByRole("alert");
    expect(alert.style.minHeight).not.toBe("");
    fill("0812344521", "905172");
    await waitFor(() => expect(alert.textContent).toBe("login_err_pin_invalid"));
  });

  it("a locked phone shows the time it opens again", async () => {
    post.mockRejectedValueOnce(new ApiError("PIN_LOCKED", 423, undefined, { locked_until: "2027-01-15T04:30:00.000Z" }));
    renderLogin();
    fill("0812344521", "905172");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("login_err_pin_locked"));
  });

  it("a temporary code from staff goes to the set-PIN page", async () => {
    post.mockResolvedValueOnce({ kind: "set_pin" });
    renderLogin();
    fill("0812344521", "777333");
    expect(await screen.findByText("set pin page")).toBeTruthy();
    expect(post).toHaveBeenCalledWith("/auth/pin/verify", { phone: "0812344521", pin: "777333", intent: "login" });
  });

  it("checks the PIN length before sending anything", async () => {
    renderLogin();
    fill("0812344521", "4829");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("pin_err_length"));
    expect(post).not.toHaveBeenCalled();
  });

  it("tells the player where to go when the PIN is forgotten, and shows no OTP wording", () => {
    renderLogin();
    expect(screen.getByText("pin_forgot")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/OTP|otp/);
  });
});
