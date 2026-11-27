import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { ThemeModeProvider } from "@rd/ui";
import { Layout } from "../src/Layout";

vi.mock("@rd/api-client", () => ({
  useGetHomeQuery: () => ({ currentData: { tiles: [], recentTransactions: [] } }),
  useGetWalletQuery: () => ({ data: { available: 100000, held: 0 } }),
}));
vi.mock("@rd/platform", () => ({
  useSession: () => ({
    status: "active",
    agent: { id: "agent", name: "Test Agent", role: "agent", entitlements: [] },
  }),
  useSessionActions: () => ({ logout: vi.fn() }),
  useTransactionEvents: vi.fn(),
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
  expect(
    screen.getByRole("button", { name: "Last action" }).compareDocumentPosition(footer) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(footer.previousElementSibling).toHaveStyle({ flex: "1" });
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
