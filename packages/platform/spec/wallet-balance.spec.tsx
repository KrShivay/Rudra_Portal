import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@rd/ui";
import { WalletBalance } from "../src/WalletBalance";

const refetchMock = vi.fn();
let walletState = {
  currentData: { available: 125000, balance: 125000, held: 0 },
  data: { available: 125000, balance: 125000, held: 0 },
  isError: false,
  isFetching: false,
  refetch: refetchMock,
};
let sessionStatus: "active" | "anonymous" = "active";

vi.mock("@rd/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@rd/api-client")>();
  return {
    ...actual,
    useGetWalletQuery: () => walletState,
  };
});

vi.mock("../src/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/session")>();
  return {
    ...actual,
    useSession: () => ({ status: sessionStatus }),
  };
});

function NavButton() {
  const navigate = useNavigate();
  return <button onClick={() => navigate("/next")}>Go</button>;
}

describe("WalletBalance", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStatus = "active";
    refetchMock.mockReset();
    walletState = {
      currentData: { available: 125000, balance: 125000, held: 0 },
      data: { available: 125000, balance: 125000, held: 0 },
      isError: false,
      isFetching: false,
      refetch: refetchMock,
    };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("masks balance by default, toggles reveal, refreshes, and re-masks after 30s, route change, or sign-out", () => {
    const { rerender } = render(
      <MemoryRouter initialEntries={["/home"]}>
        <ThemeProvider>
          <WalletBalance />
          <NavButton />
        </ThemeProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText("₹ ••••")).toBeVisible();
    expect(document.body.textContent).not.toContain("1,250");

    fireEvent.click(screen.getByRole("button", { name: "Show balance" }));
    expect(screen.getByText("₹1,250.00")).toBeVisible();
    expect(screen.queryByText("₹ ••••")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Refresh balance" }));
    expect(refetchMock).toHaveBeenCalledOnce();

    // Re-mask after 30 seconds.
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.getByText("₹ ••••")).toBeVisible();
    expect(document.body.textContent).not.toContain("1,250");

    // Reveal again, then re-mask on route change.
    fireEvent.click(screen.getByRole("button", { name: "Show balance" }));
    expect(screen.getByText("₹1,250.00")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(screen.getByText("₹ ••••")).toBeVisible();

    // Reveal again, then re-mask on session lock/sign-out.
    fireEvent.click(screen.getByRole("button", { name: "Show balance" }));
    expect(screen.getByText("₹1,250.00")).toBeVisible();
    sessionStatus = "anonymous";
    rerender(
      <MemoryRouter initialEntries={["/next"]}>
        <ThemeProvider>
          <WalletBalance />
          <NavButton />
        </ThemeProvider>
      </MemoryRouter>,
    );
    expect(screen.getByText("₹ ••••")).toBeVisible();
  });
});
