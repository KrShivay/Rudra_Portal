import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { ThemeModeProvider } from "@rd/ui";
import { Layout } from "../src/Layout";

vi.mock("@rd/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@rd/api-client")>()),
  useGetHomeQuery: () => ({ currentData: { tiles: [], recentTransactions: [] } }),
  useGetDashboardSummaryQuery: () => ({ currentData: undefined }),
  useGetWalletQuery: () => ({ data: { available: 100000, held: 0 } }),
}));
vi.mock("@rd/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@rd/platform")>()),
  useSession: () => ({
    status: "active",
    agent: { id: "agent", name: "Test Agent", role: "agent", entitlements: [] },
  }),
  useSessionActions: () => ({ logout: vi.fn() }),
  useTransactionEvents: vi.fn(),
  useServiceFavourites: () => [],
  useSettledServiceMix: () => undefined,
  toggleServiceFavourite: vi.fn(),
  orderServices: <T,>(services: readonly T[]) => ({
    ordered: [...services],
    favourites: [],
    mostUsed: [],
    other: [...services],
  }),
}));
vi.mock("../src/ShellSearch", () => ({ ShellSearch: () => null }));
vi.mock("../src/Notifications", () => ({ Notifications: () => null }));

afterEach(() => vi.unstubAllGlobals());

function show(mobile: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: mobile && query.includes("max-width"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })),
  );
  return render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ThemeModeProvider>
        <Layout remotes={[]}>
          <p>Service content</p>
          <button>Last action</button>
        </Layout>
      </ThemeModeProvider>
    </MemoryRouter>,
  );
}

it("uses a growing content area with the footer after the final page action", () => {
  show(false);
  const main = screen.getByRole("main");
  expect(main).toHaveStyle({ flex: "1", display: "flex", flexDirection: "column" });
  expect(main.parentElement).toHaveStyle({
    minHeight: "100dvh",
    display: "flex",
    flexDirection: "column",
  });
  const footer = main.querySelector("footer")!;
  const lastAction = screen.getByRole("button", { name: "Last action" });
  expect(
    lastAction.compareDocumentPosition(footer) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(footer).toHaveStyle({ marginTop: "auto" });
  expect(footer.previousElementSibling).toBe(lastAction);
});

it.each([false, true])("localizes the signed-in navigation and wallet (mobile: %s)", (mobile) => {
  show(mobile);
  const select = screen.getByTestId("shell-language-select");
  fireEvent.change(select, { target: { value: "hi" } });
  try {
    expect(screen.getByRole("link", { name: "रिपोर्ट" })).toBeVisible();
    if (mobile) fireEvent.click(screen.getByRole("button", { name: "खाता" }));
    expect(screen.getByTestId("shell-wallet-balance-toggle")).toHaveAccessibleName("बैलेंस दिखाएँ");
  } finally {
    fireEvent.change(select, { target: { value: "en" } });
  }
});

it("reserves measured mobile navigation clearance and restores it on unmount", () => {
  const disconnect = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(element: HTMLElement) {
        vi.spyOn(element, "getBoundingClientRect").mockReturnValue({ height: 112 } as DOMRect);
      }
      disconnect = disconnect;
    },
  );
  const { unmount } = show(true);
  expect(document.documentElement.style.getPropertyValue("--rd-mobile-navigation-height")).toBe(
    "112px",
  );
  expect(getComputedStyle(document.documentElement).scrollPaddingBottom).toContain(
    "--rd-mobile-navigation-height",
  );
  expect(screen.getByRole("main").parentElement).toHaveStyle({
    paddingBottom:
      "calc(var(--rd-mobile-navigation-height, calc(62px + max(18px, env(safe-area-inset-bottom, 0px)))) + 16px)",
  });
  fireEvent.click(screen.getByRole("button", { name: "Services" }));
  expect(screen.getByRole("dialog", { name: "Services" })).toBeVisible();
  unmount();
  expect(disconnect).toHaveBeenCalled();
  expect(document.documentElement.style.getPropertyValue("--rd-mobile-navigation-height")).toBe("");
});
