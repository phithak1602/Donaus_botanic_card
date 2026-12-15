import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Me } from "@bcq/shared";

const post = vi.fn(async (_path: string, _body?: unknown): Promise<unknown> => ({ ok: true }));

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

const { default: Register } = await import("./index");

const player: Me = {
  id: 7,
  nickname: "ใบบัว",
  age_group: "adult",
  locale: "th",
  prefs: {},
  phone_masked: "08x-xxx-1234",
  gp_balance: 40,
};

function renderRegister(me: Me | null) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(["me"], me);
  qc.setQueryData(["run", "current"], { run: null, gp_balance: 0 });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/start/register"]}>
        <Routes>
          <Route path="/start/register" element={<Register />} />
          <Route path="/start/pay" element={<p>payment page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return qc;
}

beforeEach(() => {
  sessionStorage.clear();
  post.mockClear();
});
afterEach(cleanup);

describe("Register for a player who is already signed in", () => {
  it("shows who is playing instead of the sign-up form, and goes straight to payment", async () => {
    sessionStorage.setItem("bcq.flow", JSON.stringify({ kind: "solo", mode: "medium", seats: 1 }));
    renderRegister(player);
    const card = screen.getByTestId("register-signed-in");
    expect(card.textContent).toContain("ใบบัว");
    expect(card.textContent).toContain("08x-xxx-1234");
    expect(document.querySelector("input[type=tel]")).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "common_next" }));
    });
    expect(screen.getByText("payment page")).toBeTruthy();
    expect(post).not.toHaveBeenCalled();
  });

  it("asks only for the team name on a team purchase, and keeps the player on the page until it is filled", async () => {
    sessionStorage.setItem("bcq.flow", JSON.stringify({ kind: "team", mode: "medium", seats: 4 }));
    renderRegister(player);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "common_next" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("purchase_err_group_name");
    expect(screen.queryByText("payment page")).toBeNull();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "ทีมบัวหลวง" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "common_next" }));
    });
    expect(screen.getByText("payment page")).toBeTruthy();
    expect(JSON.parse(sessionStorage.getItem("bcq.flow") ?? "{}").groupName).toBe("ทีมบัวหลวง");
  });

  it("signs out and shows the full sign-up form when the player picks another account", async () => {
    renderRegister(player);
    await act(async () => {
      fireEvent.click(screen.getByTestId("register-use-other-account"));
    });
    expect(post).toHaveBeenCalledWith("/auth/logout", undefined);
    await waitFor(() => expect(screen.queryByTestId("register-signed-in")).toBeNull());
    expect(document.querySelector("input[type=tel]")).not.toBeNull();
  });

  it("shows the full sign-up form to a visitor who is not signed in", () => {
    renderRegister(null);
    expect(screen.queryByTestId("register-signed-in")).toBeNull();
    expect(document.querySelector("input[type=tel]")).not.toBeNull();
  });
});
