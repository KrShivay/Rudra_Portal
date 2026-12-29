import { cleanup, render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { ThemeModeProvider } from "@rd/ui";
import { LocaleProvider, type PackFetcher } from "@rd/platform";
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

const withPacks = (node: React.ReactElement, packs?: PackFetcher) =>
  packs ? <LocaleProvider fetcher={packs}>{node}</LocaleProvider> : node;

function show(mobile: boolean, path = "/", packs?: PackFetcher) {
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
    <MemoryRouter
      initialEntries={[path]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <ThemeModeProvider>
        {withPacks(
          <Layout remotes={[]}>
            <p>Service content</p>
            <button>Last action</button>
          </Layout>,
          packs,
        )}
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

it.each([false, true])(
  "localizes the signed-in navigation and wallet (mobile: %s)",
  async (mobile) => {
    show(mobile);
    const choose = (code: "en" | "hi") => {
      const item = mobile ? `shell-language-${code}` : `shell-language-select-${code}`;
      if (!screen.queryByTestId(item)) {
        if (mobile) {
          if (!screen.queryByTestId("shell-account-language-trigger")) {
            fireEvent.click(screen.getByTestId("shell-account-menu-trigger"));
          }
          fireEvent.click(screen.getByTestId("shell-account-language-trigger"));
        } else {
          fireEvent.click(screen.getByTestId("shell-language-select"));
        }
      }
      fireEvent.click(screen.getByTestId(item));
    };
    if (mobile) expect(screen.queryByTestId("shell-language-select")).toBeNull();
    choose("hi");
    try {
      expect(await screen.findByRole("link", { name: "रिपोर्ट" })).toBeVisible();
      if (mobile) fireEvent.click(screen.getByRole("button", { name: "खाता" }));
      expect(screen.getByTestId("shell-wallet-balance-toggle")).toHaveAccessibleName(
        "बैलेंस दिखाएँ",
      );
    } finally {
      choose("en");
    }
  },
);

it("shows only the page name in the mobile header, with the Home crumb on desktop", () => {
  show(true, "/reports");
  const header = screen.getByRole("navigation", { name: "Breadcrumb" });
  expect(within(header).queryByRole("link", { name: "Home" })).toBeNull();
  expect(header).not.toHaveTextContent("›");
  cleanup();
  show(false, "/reports");
  expect(
    within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole("link", {
      name: "Home",
    }),
  ).toBeVisible();
});

it("adds the parent crumb on desktop for a Profile sub-page", () => {
  show(false, "/profile/details");
  const header = within(screen.getByRole("navigation", { name: "Breadcrumb" }));
  expect(header.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/dashboard");
  expect(header.getByRole("link", { name: "Profile" })).toHaveAttribute("href", "/profile");
  expect(header.getByText("My details")).toBeVisible();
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

it("lists a server locale in the switcher and renders its pack with no rebuild", async () => {
  const packs: PackFetcher = {
    locales: async () => [
      { tag: "mr", nativeName: "मराठी", direction: "ltr", fallbackChain: ["hi", "en"] },
    ],
    pack: async (tag): Promise<Record<string, string>> =>
      tag === "mr" ? { "shell.chrome.Reports": "अहवाल" } : {},
  };
  show(false, "/", packs);
  fireEvent.click(screen.getByTestId("shell-language-select"));
  const item = await screen.findByTestId("shell-language-select-mr");
  expect(item).toHaveTextContent("मराठी");
  try {
    fireEvent.click(item);
    // Pack text wins; keys the pack lacks fall back through Hindi, as for `hi`.
    expect(await screen.findByRole("link", { name: "अहवाल" })).toBeVisible();
    expect(screen.getByRole("navigation", { name: "मुख्य नेविगेशन" })).toBeVisible();
    expect(document.documentElement.lang).toBe("mr");
    expect(screen.getByTestId("shell-language-select")).toHaveTextContent("MR");
  } finally {
    fireEvent.click(screen.getByTestId("shell-language-select"));
    fireEvent.click(screen.getByTestId("shell-language-select-en"));
  }
});

it("UX-4.51 renders a script-neutral globe icon on the portal language switcher", () => {
  show(false);
  const switcher = screen.getByTestId("shell-language-select");
  expect(switcher.querySelector('[data-testid="LanguageOutlinedIcon"]')).toBeInTheDocument();
  expect(switcher.querySelector('[data-testid="TranslateOutlinedIcon"]')).toBeNull();
});
