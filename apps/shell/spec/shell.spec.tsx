import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { render, screen, cleanup, fireEvent, waitFor, within, act } from "@testing-library/react";
import { useStore } from "react-redux";
import {
  ApiErrorToasts,
  ApiStoreProvider,
  SessionProvider,
  ConfigProvider,
  useLeaveGuard,
  type AppConfig,
  type RemoteRoutes,
} from "@rd/platform";
import {
  api,
  reportApiError,
  type GetHomeApiResponse,
  type GetTransactionApiResponse,
} from "@rd/api-client";
import { setLanguage, ThemeModeProvider, ToastProvider } from "@rd/ui";
import { Shell } from "../src/Shell";
import { loadRemoteRoutes, type RemoteRuntime } from "../src/remotes";
vi.mock("use-sync-external-store/shim/with-selector", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useSyncExternalStoreWithSelector: (
      subscribe: Parameters<typeof useSyncExternalStore>[0],
      getSnapshot: () => unknown,
      getServerSnapshot: () => unknown,
      selector: (value: unknown) => unknown,
    ) => selector(useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)),
  };
});
const walletUrl = "http://localhost:3001/portal/wallet/v1/wallet";
const homeUrl = "http://localhost:3001/portal/dashboard/v1/home";
const summaryUrl = "http://localhost:3001/portal/dashboard/v1/dashboard/summary";
const wallet = { currency: "INR", balance: 125_000, held: 25_000, available: 100_000 };
const home: GetHomeApiResponse = { banners: [], notices: [], tiles: [], recentTransactions: [] };
const server = setupServer(
  http.get("http://localhost:3001/portal/profile/v1/me/profile/terms", () =>
    HttpResponse.json({
      documents: [
        {
          document: "terms",
          currentVersion: "2026-11",
          acceptedVersion: "2026-11",
          acceptedAt: "2026-11-21T05:00:00Z",
        },
      ],
    }),
  ),
  http.get(walletUrl, () => HttpResponse.json(wallet)),
  http.get(homeUrl, () => HttpResponse.json(home)),
  http.get(summaryUrl, () => HttpResponse.json({ serviceMix: [] })),
  http.get("http://localhost:3001/portal/auth/v1/me", () =>
    HttpResponse.json({
      id: "fixture",
      mobile: "9000000001",
      name: "Fictional Agent",
      role: "agent",
      entitlements: [
        { serviceCode: "recharge", enabled: true },
        { serviceCode: "aeps", enabled: false },
        { serviceCode: "settlement", enabled: true },
      ],
      required: [],
      agentCode: "10000001",
      moneyBlockedUntil: null,
    }),
  ),
);
beforeAll(() => {
  server.listen({ onUnhandledRequest: "error" });
  Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  const locate = (ok: PositionCallback) => {
    const stamp = Date.now();
    ok({
      coords: {
        latitude: 12.9716,
        longitude: 77.5946,
        accuracy: 10,
        altitude: null,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
        toJSON: () => ({}),
      },
      timestamp: stamp,
      toJSON: () => ({}),
    });
  };
  Object.defineProperty(navigator, "geolocation", {
    value: {
      watchPosition: (ok: PositionCallback) => {
        locate(ok);
        return 1;
      },
      getCurrentPosition: locate,
      clearWatch: () => {},
    },
    configurable: true,
  });
});
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
  localStorage.clear();
});
afterAll(() => server.close());
const config: AppConfig = {
  apiUrl: "http://localhost:3001",
  remotes: { dashboard: "https://one.example.test/mf-manifest.json" },
  flags: {},
};
const contract: RemoteRoutes = {
  routes: [
    {
      path: "/dashboard",
      lazy: async () => ({ Component: () => <h1>Remote dashboard placeholder</h1> }),
    },
    {
      path: "/reports",
      lazy: async () => ({ Component: () => <h1>Remote reports placeholder</h1> }),
    },
    {
      path: "/recharge",
      lazy: async () => ({ Component: () => <h1>Remote recharge placeholder</h1> }),
    },
  ],
  services: [
    { code: "credit", name: "Load wallet", path: "/credit", icon: "wallet" },
    { code: "bc", name: "Money transfer", path: "/bc", icon: "wallet" },
    { code: "bbps", name: "Bill payments", path: "/bbps", icon: "wallet" },
    { code: "extra", name: "Other service", path: "/other", icon: "wallet" },
    {
      code: "recharge",
      name: "Recharge",
      path: "/recharge",
      icon: "smartphone",
      entitlement: "recharge",
    },
    {
      code: "recharge-business",
      name: "Business recharge",
      path: "/recharge/business",
      icon: "smartphone",
      entitlement: "recharge",
    },
    {
      code: "settlement",
      name: "Settlement",
      path: "/settlement",
      icon: "settlement",
      entitlement: "settlement",
    },
    { code: "aeps", name: "AePS", path: "/aeps", icon: "fingerprint", entitlement: "aeps" },
  ],
};
const serviceNames = [
  "Recharge",
  "Bill payments",
  "Money transfer",
  "Settlement",
  "AePS",
  "Wallet top-up",
  "Business recharge",
  "Other service",
];
function fixture(runtime: RemoteRuntime, path = "/dashboard", appConfig = config) {
  return render(
    <ThemeModeProvider>
      <ConfigProvider config={appConfig}>
        <ApiStoreProvider>
          <ToastProvider>
            <SessionProvider>
              <ApiErrorToasts />
              <Shell runtime={runtime} initialEntries={[path]} />
            </SessionProvider>
          </ToastProvider>
        </ApiStoreProvider>
      </ConfigProvider>
    </ThemeModeProvider>,
  );
}
it("renders a lazy remote route inside the shell layout", async () => {
  const runtime = { register: vi.fn(), load: vi.fn().mockResolvedValue({ routes: contract }) };
  fixture(runtime);
  expect(
    await screen.findByRole("heading", { name: "Remote dashboard placeholder" }),
  ).toBeVisible();
  const nav = screen.getByRole("navigation", { name: "Main navigation" });
  expect(within(nav).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  expect(within(nav).getByRole("link", { name: "Reports" })).toHaveAttribute("href", "/reports");
  expect(nav.closest("header")).toBeVisible();
  expect(screen.queryByRole("complementary")).toBeNull();
  expect(within(nav).getByRole("link", { name: "Statement" })).toHaveAttribute(
    "href",
    "/statement",
  );
  expect(within(nav).getByRole("link", { name: "Settlement" })).toHaveAttribute(
    "href",
    "/settlement",
  );
  expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
  expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute(
    "href",
    "#main-content",
  );
  expect(runtime.register).toHaveBeenCalledWith([
    { name: "dashboard", entry: config.remotes.dashboard },
  ]);
  expect(runtime.load).toHaveBeenCalledWith("dashboard/routes");
});
it("shows remote unavailable in the shell and reloads the failed remote", async () => {
  const runtime = {
    register: vi.fn(),
    load: vi
      .fn()
      .mockRejectedValueOnce(new Error("network unavailable"))
      .mockResolvedValue({ routes: contract }),
  };
  fixture(runtime);
  expect(await screen.findByRole("heading", { name: "This page could not load" })).toBeVisible();
  expect(screen.getByTestId("shell-remote-error-dashboard")).toHaveTextContent("Reference:");
  expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Go to home" })).toHaveAttribute("href", "/");
  expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(
    await screen.findByRole("heading", { name: "Remote dashboard placeholder" }),
  ).toBeVisible();
  expect(runtime.load).toHaveBeenCalledTimes(2);
  expect(runtime.load).toHaveBeenLastCalledWith("dashboard/routes");
  expect(runtime.register).toHaveBeenLastCalledWith(
    [{ name: "dashboard", entry: config.remotes.dashboard }],
    { force: true },
  );
});

it("catches a crashing remote route and recovers on retry without losing the layout", async () => {
  const crashing: RemoteRoutes = {
    ...contract,
    routes: contract.routes.map((route) =>
      route.path === "/dashboard"
        ? {
            ...route,
            lazy: async () => ({
              Component: () => {
                throw new Error("remote render failed");
              },
            }),
          }
        : route,
    ),
  };
  const runtime = {
    register: vi.fn(),
    load: vi
      .fn()
      .mockResolvedValueOnce({ routes: crashing })
      .mockResolvedValue({ routes: contract }),
  };
  fixture(runtime);
  expect(await screen.findByTestId("shell-remote-error-dashboard")).toHaveTextContent("Reference:");
  expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  fireEvent.click(screen.getByTestId("shell-error-retry"));
  expect(
    await screen.findByRole("heading", { name: "Remote dashboard placeholder" }),
  ).toBeVisible();
});

it("renders a 404 for unknown routes and offers navigation home", async () => {
  const runtime = { register: vi.fn(), load: vi.fn().mockResolvedValue({ routes: contract }) };
  fixture(runtime, "/missing");
  expect(await screen.findByRole("heading", { name: "Page not found" })).toBeVisible();
  fireEvent.click(screen.getByRole("link", { name: "Go to home" }));
  expect(
    await screen.findByRole("heading", { name: "Remote dashboard placeholder" }),
  ).toBeVisible();
});

it("masks available balance by default, toggles visibility, and refetches on focus", async () => {
  const runtime = { register: vi.fn(), load: vi.fn().mockResolvedValue({ routes: contract }) };
  fixture(runtime);
  expect(await screen.findByText("₹ ••••")).toBeVisible();
  expect(document.body.textContent).not.toContain("1,000");
  fireEvent.click(screen.getByRole("button", { name: "Show balance" }));
  const amount = await screen.findByText("₹1,000.00");
  expect(amount).toBeVisible();
  fireEvent.mouseOver(amount);
  expect(await screen.findByRole("tooltip", { name: "Held: ₹250.00" })).toBeVisible();
  server.use(http.get(walletUrl, () => HttpResponse.json({ ...wallet, available: 20_000 })));
  fireEvent.focus(window);
  expect(await screen.findByText("₹200.00")).toBeVisible();
});

it("shows loading and unavailable chip states without a fallback balance", async () => {
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  server.use(
    http.get(walletUrl, async () => {
      await pending;
      return HttpResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 });
    }),
  );
  const runtime = { register: vi.fn(), load: vi.fn().mockResolvedValue({ routes: contract }) };
  fixture(runtime);
  try {
    expect(await screen.findByLabelText("Loading balance")).toBeVisible();
  } finally {
    finish();
  }
  await waitFor(() => expect(screen.getByLabelText("Balance unavailable")).toBeVisible());
  expect(screen.queryByLabelText(/^Balance:/)).toBeNull();
});
it("isolates a lazy route failure inside the shell", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  fixture({
    register: vi.fn(),
    load: vi.fn().mockResolvedValue({
      routes: {
        ...contract,
        routes: [
          { path: "/dashboard", lazy: () => Promise.reject(new Error("chunk unavailable")) },
        ],
      },
    }),
  });
  expect(await screen.findByText(/This service could not load/)).toBeTruthy();
  expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
});
it.each(["/kyc", "/downloads", "/profile/security", "/refunds", "/subagents/abc"])(
  "offers to retry when the dashboard remote is unavailable at %s",
  async (path) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fixture(
      { register: vi.fn(), load: vi.fn().mockRejectedValue(new Error("Dashboard unavailable")) },
      path,
    );
    expect(await screen.findByRole("heading", { name: "This page could not load" })).toBeVisible();
  },
);
it.each([
  ["distributor", true],
  ["agent", false],
])("shows the Sub-agents link only to distributors (%s)", async (role, visible) => {
  server.use(
    http.get("http://localhost:3001/portal/auth/v1/me", () =>
      HttpResponse.json({
        id: "fixture",
        mobile: "9000000001",
        name: "Fictional Agent",
        role,
        entitlements: [],
        required: [],
        agentCode: "10000001",
        moneyBlockedUntil: null,
      }),
    ),
  );
  fixture(runtimeWithServices());
  expect(await screen.findByRole("navigation", { name: "Main navigation" })).toBeVisible();
  expect(screen.queryByRole("link", { name: "Settlement" })).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: /Account menu for Fictional Agent/ }));
  const menu = screen.getByRole("menu", { name: "Account" });
  const link = within(menu).queryByRole("menuitem", { name: "Sub-agents" });
  if (visible) expect(link).toHaveAttribute("href", "/subagents");
  else expect(link).toBeNull();
});
it("registers the changed manifest URL from config without a new build", async () => {
  const runtime = { register: vi.fn(), load: vi.fn().mockResolvedValue({ routes: contract }) };
  await loadRemoteRoutes(config, runtime);
  cleanup();
  await loadRemoteRoutes(
    { ...config, remotes: { dashboard: "https://two.example.test/mf-manifest.json" } },
    runtime,
  );
  expect(runtime.register).toHaveBeenLastCalledWith([
    { name: "dashboard", entry: "https://two.example.test/mf-manifest.json" },
  ]);
});

it.each(["/credit", "/credit/requests"])(
  "offers to retry when credit is unavailable at %s",
  async (path) => {
    const runtime = {
      register: vi.fn(),
      load: vi.fn(async (id: string) => {
        if (id === "dashboard/routes")
          return {
            routes: {
              ...contract,
              services: contract.services.filter(({ code }) => code !== "credit"),
            },
          };
        throw new Error("Credit unavailable");
      }),
    };
    const credit = "https://credit.example.test/mf-manifest.json";
    fixture(runtime, path, { ...config, remotes: { ...config.remotes, credit } });
    expect(await screen.findByRole("heading", { name: "This page could not load" })).toBeVisible();
    expect(screen.getByRole("navigation", { name: "Main navigation" })).toHaveTextContent("Home");
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toHaveTextContent(
      "Wallet top-up",
    );
    const trigger = screen.getByRole("button", { name: "Services" });
    fireEvent.click(trigger);
    const menu = screen.getByRole("menu", { name: "Services" });
    expect(
      within(menu).getByRole("menuitem", { name: "Wallet top-up Temporarily unavailable" }),
    ).toHaveAttribute("href", "/credit");
    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => expect(menu).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(runtime.load).toHaveBeenLastCalledWith("credit/routes"));
    expect(runtime.register).toHaveBeenLastCalledWith([{ name: "credit", entry: credit }], {
      force: true,
    });
  },
);

const runtimeWithServices = () => ({
  register: vi.fn(),
  load: vi.fn().mockResolvedValue({ routes: contract }),
});

it("groups enabled and unrestricted services with unknown codes under Other", async () => {
  fixture({
    register: vi.fn(),
    load: vi.fn().mockResolvedValue({
      routes: {
        ...contract,
        services: [
          ...contract.services,
          { code: "pg", name: "Card payments", path: "/pg", icon: "card" },
          { code: "refunds", name: "Refunds", path: "/refunds", icon: "receipt" },
          { code: "commission", name: "My commission", path: "/commission", icon: "wallet" },
          {
            code: "devices",
            name: "Device booking",
            path: "/devices",
            icon: "device",
            entitlement: "aeps",
          },
        ],
      },
    }),
  });
  fireEvent.click(await screen.findByRole("button", { name: "Services" }));
  const menu = screen.getByRole("menu", { name: "Services" });
  const grouped = within(menu)
    .getAllByRole("group")
    .map((group) => [
      group.firstElementChild?.textContent,
      within(group)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ]);
  expect(grouped).toEqual([
    ["Send and collect", ["Money transfer"]],
    ["Cash", ["Settlement", "AePS", "Wallet top-up"]],
    ["Bills and recharge", ["Recharge", "Bill payments"]],
    ["Cards, loans, cover", ["Card payments"]],
    ["Other", ["Refunds", "My commission", "Business recharge", "Other service"]],
  ]);
  // AePS offers Registration from its page; a service that is off is not listed.
  expect(within(menu).getByRole("menuitem", { name: "AePS" })).not.toHaveAttribute("aria-disabled");
  expect(within(menu).queryByRole("menuitem", { name: /Device booking/ })).toBeNull();
  expect(screen.getByText("Services and availability")).toBeVisible();
});

it("opens Services by keyboard, moves focus and restores it on Escape", async () => {
  fixture(runtimeWithServices());
  const trigger = await screen.findByRole("button", { name: "Services" });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
  const menu = screen.getByRole("menu", { name: "Services" });
  const first = within(menu).getByRole("menuitem", { name: "Money transfer" });
  const settlement = within(menu).getByRole("menuitem", { name: "Settlement" });
  expect(trigger).toHaveAttribute("aria-expanded", "true");
  expect(first).toHaveFocus();
  fireEvent.keyDown(first, { key: "ArrowRight" });
  expect(settlement).toHaveFocus();
  fireEvent.keyDown(settlement, { key: "ArrowDown" });
  const aeps = within(menu).getByRole("menuitem", { name: "AePS" });
  expect(aeps).toHaveFocus();
  fireEvent.keyDown(aeps, { key: "ArrowUp" });
  expect(settlement).toHaveFocus();
  fireEvent.keyDown(settlement, { key: "Escape" });
  await waitFor(() => expect(menu).not.toBeInTheDocument());
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(trigger).toHaveFocus();
});

it("closes Services on an outside click and after selecting a shortcut", async () => {
  fixture(runtimeWithServices());
  const trigger = await screen.findByRole("button", { name: "Services" });
  fireEvent.click(trigger);
  const menu = screen.getByRole("menu", { name: "Services" });
  fireEvent.click(menu.closest(".MuiPopover-root")!.querySelector(".MuiBackdrop-root")!);
  await waitFor(() => expect(menu).not.toBeInTheDocument());
  fireEvent.click(trigger);
  const reopened = screen.getByRole("menu", { name: "Services" });
  const item = within(reopened).getByRole("menuitem", { name: "Business recharge" });
  fireEvent.keyDown(reopened, { key: item.getAttribute("aria-keyshortcuts")! });
  await waitFor(() => expect(reopened).not.toBeInTheDocument());
  const breadcrumb = within(screen.getByRole("navigation", { name: "Breadcrumb" }));
  expect(breadcrumb.getByText("Business recharge")).toHaveAttribute("aria-current", "page");
  fireEvent.click(trigger);
  const active = within(screen.getByRole("menu", { name: "Services" }));
  expect(active.getByRole("menuitem", { name: "Business recharge" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(active.getByRole("menuitem", { name: "Recharge" })).not.toHaveAttribute("aria-current");
});

it.each(["/profile/tpin", "/reports"])("labels the breadcrumb for %s", async (path) => {
  fixture(runtimeWithServices(), path);
  const breadcrumb = await screen.findByRole("navigation", { name: "Breadcrumb" });
  expect(within(breadcrumb).getByRole("link", { name: "Home" })).toHaveAttribute(
    "href",
    "/dashboard",
  );
  expect(
    within(breadcrumb).getByText(path === "/reports" ? "Reports" : "Change TPIN"),
  ).toHaveAttribute("aria-current", "page");
});

it("keeps the current mobile breadcrumb on one line and highlights its parent section", async () => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: media.includes("1023.95px"),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
  fixture(runtimeWithServices(), "/profile/tpin");
  const breadcrumb = await screen.findByRole("navigation", { name: "Breadcrumb" });
  const current = within(breadcrumb).getByText("Change TPIN");
  expect(current).toHaveAttribute("aria-current", "page");
  expect(current).toHaveAttribute("title", "Change TPIN");
  // Visually hidden on mobile: the page h1 carries the visible title.
  expect(current).toHaveStyle({ position: "absolute", whiteSpace: "nowrap" });
  const bottomNav = screen.getByRole("navigation", { name: "Bottom navigation" });
  expect(within(bottomNav).getByRole("button", { name: "Account" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
  const drawer = screen.getByRole("dialog", { name: "Navigation" });
  expect(within(drawer).getByRole("link", { name: "Profile" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  fireEvent.click(within(drawer).getByRole("button", { name: "Close navigation" }));
  await waitFor(() => expect(drawer).not.toBeInTheDocument());
});

const accountItems = [
  "Profile",
  "Change PIN",
  "Change TPIN",
  "Change password",
  "Downloads",
  "Statement",
  "Load wallet",
  "Sign out",
];

it("offers profile and security pages in the account menu and logs out", async () => {
  const logout = vi.fn(() => HttpResponse.json({ status: "ok" }));
  server.use(
    http.post("http://localhost:3001/portal/auth/v1/logout", logout),
    http.get("http://localhost:3001/portal/auth/v1/captcha", () =>
      HttpResponse.json({
        id: "fixture",
        image:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
        length: 5,
        expiresIn: 120,
      }),
    ),
  );
  fixture(runtimeWithServices());
  fireEvent.click(await screen.findByRole("button", { name: /Account menu for Fictional Agent/ }));
  const menu = screen.getByRole("menu", { name: "Account" });
  expect(within(menu).getByText("Agent code: 10000001")).toBeVisible();
  expect(within(menu).queryByText("ID: fixture")).toBeNull();
  expect(within(menu).getByText("Active")).toBeVisible();
  expect(within(menu).getByTestId("shell-account-profile")).toHaveAttribute("href", "/profile");
  expect(within(menu).getByTestId("shell-account-profile")).toHaveTextContent("View profile");
  for (const [name, href] of [
    ["Downloads", "/downloads"],
    ["KYC", "/kyc"],
    ["Help & support", "/support"],
  ]) {
    expect(within(menu).getByRole("menuitem", { name })).toHaveAttribute("href", href);
  }
  expect(within(menu).getByTestId("shell-account-sign-out")).toBeVisible();

  // Security sub-view and Back focus return
  const securityTrigger = within(menu).getByTestId("shell-account-security-trigger");
  fireEvent.click(securityTrigger);
  for (const [name, href] of [
    ["Security", "/profile/security"],
    ["Change PIN", "/profile/pin"],
    ["Change TPIN", "/profile/tpin"],
    ["Change password", "/profile/password"],
  ]) {
    expect(within(menu).getByRole("menuitem", { name })).toHaveAttribute("href", href);
  }
  fireEvent.click(within(menu).getByTestId("shell-account-back"));
  expect(within(menu).getByTestId("shell-account-security-trigger")).toHaveFocus();

  // Legal & grievance sub-view and Back focus return
  fireEvent.click(within(menu).getByTestId("shell-account-legal-trigger"));
  for (const [name, href] of [
    ["Terms of use", "/legal/terms"],
    ["Privacy policy", "/legal/privacy"],
    ["Grievance officer", "/legal/grievance"],
  ]) {
    expect(within(menu).getByRole("menuitem", { name })).toHaveAttribute("href", href);
  }
  fireEvent.click(within(menu).getByTestId("shell-account-back"));
  expect(within(menu).getByTestId("shell-account-legal-trigger")).toHaveFocus();

  // Appearance sub-view
  fireEvent.click(within(menu).getByTestId("shell-account-appearance-trigger"));
  const options = within(menu).getAllByRole("menuitemradio");
  expect(options.map((option) => option.textContent)).toEqual(["Light", "Dark", "System"]);
  fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Dark" }));
  expect(document.documentElement).toHaveAttribute("data-rd-theme", "dark");

  // Reopen, check Appearance shows Dark, and verify Escape returns focus to trigger
  const trigger = screen.getByRole("button", { name: /Account menu for Fictional Agent/ });
  fireEvent.click(trigger);
  expect(
    within(screen.getByRole("menu", { name: "Account" })).getByTestId(
      "shell-account-appearance-trigger",
    ),
  ).toHaveTextContent("Dark");
  fireEvent.keyDown(screen.getByRole("menu", { name: "Account" }), { key: "Escape" });
  expect(trigger).toHaveFocus();

  fireEvent.click(trigger);
  fireEvent.click(
    within(screen.getByRole("menu", { name: "Account" })).getByTestId(
      "shell-account-appearance-trigger",
    ),
  );
  expect(
    within(screen.getByRole("menu", { name: "Account" })).getByRole("menuitemradio", {
      name: "Dark",
    }),
  ).toHaveAttribute("aria-checked", "true");
  fireEvent.click(
    within(screen.getByRole("menu", { name: "Account" })).getByRole("menuitem", {
      name: "Sign out",
    }),
  );
  expect(await screen.findByLabelText(/Captcha answer/)).toBeVisible();
  expect(logout).toHaveBeenCalledTimes(1);
});

it("uses one mobile bottom navigation with Search and the Services and Account sheets", async () => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: media.includes("max-width"),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
  fixture(runtimeWithServices());
  const nav = await screen.findByRole("navigation", { name: "Bottom navigation" });
  expect(nav.closest("header")).toBeNull();
  expect(nav).toHaveStyle({ position: "fixed" });
  expect(within(nav).getByRole("link", { name: "Home" })).toBeVisible();
  expect(within(nav).getByRole("link", { name: "Reports" })).toBeVisible();

  fireEvent.click(within(nav).getByRole("button", { name: "Services" }));
  const services = screen.getByRole("dialog", { name: /^Services$/ });
  const servicesId = services.getAttribute("aria-labelledby")!;
  expect(document.querySelectorAll("#" + CSS.escape(servicesId))).toHaveLength(1);
  expect(document.getElementById(servicesId)?.textContent).toBe("Services");
  expect(
    within(services)
      .getAllByRole("menuitem")
      .map((item) => item.textContent),
  ).toEqual(serviceNames);
  fireEvent.click(within(services).getByRole("button", { name: "Close services" }));
  await waitFor(() => expect(services).not.toBeInTheDocument());

  fireEvent.click(within(nav).getByRole("button", { name: "Search" }));
  const palette = screen.getByRole("dialog", { name: "Search commands" });
  expect(within(palette).getByRole("option", { name: "Find transaction by ID" })).toBeVisible();
  fireEvent.click(within(palette).getByRole("button", { name: "Close search" }));
  await waitFor(() => expect(palette).not.toBeInTheDocument());

  fireEvent.click(within(nav).getByRole("button", { name: "Account" }));
  const account = screen.getByRole("dialog", { name: /^Account$/ });
  const accountId = account.getAttribute("aria-labelledby")!;
  expect(document.querySelectorAll("#" + CSS.escape(accountId))).toHaveLength(1);
  expect(document.getElementById(accountId)?.textContent).toBe("Account");
  expect(
    within(account)
      .getAllByRole("menuitem")
      .map((item) => item.textContent),
  ).toEqual(accountItems);
  expect(await within(account).findByText("₹ ••••")).toBeVisible();
  expect(within(account).getByRole("button", { name: "Show balance" })).toBeVisible();
  expect(within(account).getByRole("button", { name: /^Theme:/ })).toBeVisible();
});

it("opens and closes the mobile navigation drawer with focus restoration", async () => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: media.includes("1023.95px"),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
  fixture(runtimeWithServices());
  const hamburger = await screen.findByRole("button", { name: "Open navigation" });
  expect(screen.queryByRole("complementary")).toBeNull();
  hamburger.focus();
  fireEvent.click(hamburger);
  const drawer = screen.getByRole("dialog", { name: "Navigation" });
  const close = within(drawer).getByRole("button", { name: "Close navigation" });
  expect(close).toHaveFocus();
  expect(within(drawer).getByRole("group", { name: "Services" })).toBeVisible();
  fireEvent.keyDown(close, { key: "Escape" });
  fireEvent.click(drawer.parentElement!);
  expect(drawer).toBeVisible();
  fireEvent.click(close);
  await waitFor(() => expect(drawer).not.toBeInTheDocument());
  expect(hamburger).toHaveFocus();
  fireEvent.click(within(hamburger.closest("header")!).getByRole("button", { name: "Search" }));
  expect(screen.getByRole("combobox", { name: "Search" })).toHaveFocus();
});

const transaction: GetTransactionApiResponse = {
  id: "2b1774eb-927d-4d91-be32-87a46bb715d1",
  service: "recharge",
  amount: 12000,
  state: "pending",
  reason: null,
  partnerRef: null,
  createdAt: "2026-11-20T07:00:00.000Z",
  updatedAt: "2026-11-20T07:00:00.000Z",
  completedAt: null,
  reversedAt: null,
};

it("opens search with the shortcut or button, groups commands and navigates by keyboard", async () => {
  server.use(
    http.get(homeUrl, () =>
      HttpResponse.json({
        ...home,
        recentTransactions: Array.from({ length: 6 }, (_, index) => ({
          ...transaction,
          id: transaction.id.slice(0, -1) + index,
        })),
      }),
    ),
  );
  fixture(runtimeWithServices());
  const button = await screen.findByRole("button", { name: "Search" });
  button.focus();
  fireEvent.keyDown(button, { key: "k", ctrlKey: true });
  const palette = screen.getByRole("dialog", { name: "Search commands" });
  const input = within(palette).getByRole("combobox", { name: "Search" });
  expect(input).toHaveFocus();
  expect(within(palette).getByRole("group", { name: "Pages" })).toBeVisible();
  expect(within(palette).getByRole("option", { name: "AePS" })).toBeVisible();
  const recent = await within(palette).findByRole("group", { name: "Recent transactions" });
  expect(within(recent).getAllByRole("option")).toHaveLength(5);
  fireEvent.click(within(palette).getByRole("button", { name: "Close search" }));
  await waitFor(() => expect(palette).not.toBeInTheDocument());
  expect(button).toHaveFocus();
  fireEvent.click(button);
  const search = screen.getByRole("combobox", { name: "Search" });
  fireEvent.change(search, { target: { value: "recharge" } });
  expect(
    within(screen.getByRole("group", { name: "Services" })).getByRole("option", {
      name: "Recharge",
    }),
  ).toBeVisible();
  fireEvent.keyDown(search, { key: "Enter" });
  expect(await screen.findByRole("heading", { name: "Remote recharge placeholder" })).toBeVisible();
});

it("requires a full ID and opens the matching Reports invoice", async () => {
  const lookup = vi.fn(({ params }) =>
    params.id === transaction.id
      ? HttpResponse.json(transaction)
      : HttpResponse.json(
          { code: "TRANSACTION_NOT_FOUND", detail: "Transaction not found." },
          { status: 404 },
        ),
  );
  server.use(http.get("http://localhost:3001/portal/transactions/v1/transactions/:id", lookup));
  fixture(runtimeWithServices());
  fireEvent.click(await screen.findByRole("button", { name: "Search" }));
  fireEvent.click(screen.getByRole("option", { name: "Find transaction by ID" }));
  const find = screen.getByRole("dialog", { name: "Find transaction by ID" });
  const input = within(find).getByRole("textbox", { name: "Transaction ID" });
  const submit = within(find).getByRole("button", { name: "Find transaction" });
  expect(input).toHaveFocus();
  fireEvent.keyDown(input, { key: "Escape" });
  fireEvent.click(find.parentElement!);
  expect(find).toBeVisible();
  fireEvent.change(input, { target: { value: transaction.id.slice(0, 8) } });
  fireEvent.click(submit);
  expect(within(find).getByText("Enter the full transaction ID.")).toBeVisible();
  expect(lookup).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: transaction.id.replace(/^2/, "3") } });
  fireEvent.click(submit);
  expect(await within(find).findByText("Transaction not found.")).toBeVisible();
  const outcome = await screen.findByRole("alertdialog", { name: "Request failed" });
  expect(outcome).toHaveAccessibleDescription("Transaction not found.");
  fireEvent.click(within(outcome).getByRole("button", { name: "Close" }));
  fireEvent.change(input, { target: { value: transaction.id } });
  fireEvent.click(submit);
  const invoice = await screen.findByRole("dialog", { name: "Transaction status" });
  expect(within(invoice).getByText(transaction.id)).toBeVisible();
  fireEvent.click(within(invoice).getByRole("button", { name: "Close" }));
  expect(await screen.findByRole("heading", { name: "Remote reports placeholder" })).toBeVisible();
});

it("counts notices and banners independently and remembers when they were read", async () => {
  server.use(
    http.get(homeUrl, () =>
      HttpResponse.json({
        ...home,
        notices: [
          {
            id: "1",
            title: "Maintenance notice",
            body: "Maintenance starts tonight.",
            severity: "info",
          },
        ],
        banners: [
          {
            id: "1",
            title: "New wallet feature",
            body: "A feature is ready to use.",
            linkRoute: null,
          },
        ],
      }),
    ),
  );
  fixture(runtimeWithServices());
  fireEvent.click(await screen.findByRole("button", { name: "Notifications, 2 unread" }));
  const popover = screen.getByRole("dialog", { name: "Notifications" });
  expect(within(popover).getByText("Maintenance notice")).toBeVisible();
  expect(within(popover).getByText("New wallet feature")).toBeVisible();
  const markRead = within(popover).getByRole("button", { name: "Mark all as read" });
  fireEvent.click(markRead);
  expect(markRead).toHaveAttribute("aria-disabled", "true");
  fireEvent.keyDown(markRead, { key: "Escape" });
  expect(await screen.findByRole("button", { name: "Notifications, 0 unread" })).toBeVisible();
  cleanup();
  fixture(runtimeWithServices());
  fireEvent.click(await screen.findByRole("button", { name: "Notifications, 0 unread" }));
  const reopened = screen.getByRole("dialog", { name: "Notifications" });
  expect(await within(reopened).findByText("Maintenance notice")).toBeVisible();
  expect(within(reopened).queryByText(/· Unread/)).toBeNull();
});

it.each([
  { routes: [], nav: [] },
  { routes: [], services: {} },
  { routes: {}, services: [] },
])("rejects an invalid remote export %#", async (routes) => {
  const runtime = { register: vi.fn(), load: vi.fn().mockResolvedValue({ routes }) };
  expect(await loadRemoteRoutes(config, runtime)).toEqual([{ name: "dashboard", failed: true }]);
});

it("accepts remotes with an empty services array", async () => {
  const routes = { routes: [], services: [] };
  const runtime = { register: vi.fn(), load: vi.fn().mockResolvedValue({ routes }) };
  expect(await loadRemoteRoutes(config, runtime)).toEqual([
    { name: "dashboard", contract: routes, failed: false },
  ]);
});

it("shows API outcome dialogs with signed-in support details and skips inline errors", async () => {
  fixture(runtimeWithServices(), "/dashboard", { ...config, releaseId: "20261204T070000Z" });
  await screen.findByText("₹ ••••");
  act(() => {
    reportApiError({ status: 422, data: { code: "OTP_INVALID", detail: "Wrong OTP" } });
    reportApiError({
      status: 429,
      data: { detail: "Too many requests." },
      headers: { retryAfter: "14" },
    });
  });
  expect(screen.queryByText("Wrong OTP")).toBeNull();
  const firstAlert = screen.getByRole("alertdialog", { name: "Request failed" });
  expect(within(firstAlert).getByText("Too many requests.")).toBeVisible();
  expect(within(firstAlert).getByText("Try again in 14 s")).toBeVisible();
  // The signed-in dialog names the agent in full; copied details stay masked.
  const summary = within(firstAlert).getByTestId("support-details-summary");
  expect(summary).toHaveTextContent("Agent code10000001");
  expect(summary).toHaveTextContent("Mobile9000000001");
  expect(within(firstAlert).queryByText(/^Ref /)).toBeNull();
  fireEvent.click(within(firstAlert).getByTestId("support-details-toggle"));
  expect(within(firstAlert).getByText("App 2.3.0 · Build 20261204T070000Z")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  act(() => {
    reportApiError({
      status: 500,
      data: { detail: "Upstream error." },
      headers: { requestId: "req-abc-123" },
    });
  });
  const secondAlert = screen.getByRole("alertdialog", { name: "Request failed" });
  expect(secondAlert).toHaveTextContent("Upstream error.");
  expect(within(secondAlert).getByText("Ref req-abc-")).toBeVisible();
  fireEvent.click(within(secondAlert).getByTestId("support-details-toggle"));
  expect(within(secondAlert).getByText("Ref req-abc-123")).toBeVisible();
});

it("opens the three legal documents from the login footer without a session", async () => {
  const visited: string[] = [];
  server.use(
    http.get("http://localhost:3001/portal/auth/v1/me", () =>
      HttpResponse.json({ code: "SESSION_EXPIRED" }, { status: 401 }),
    ),
    http.get("http://localhost:3001/portal/auth/v1/captcha", () =>
      HttpResponse.json({
        id: "captcha-fixture",
        image:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
        length: 5,
        expiresIn: 300,
      }),
    ),
    http.get("http://localhost:3001/portal/support/v1/tickets", () => {
      visited.push("tickets");
      return HttpResponse.json({ items: [], hasMore: false });
    }),
  );
  fixture(runtimeWithServices(), "/login", {
    ...config,
    brand: {
      name: "Fixture Portal",
      legalName: "Fixture Payments",
      support: { grievanceEmail: "grievance@example.test" },
    },
  });
  for (const name of ["Terms of use", "Privacy policy", "Grievance officer"]) {
    fireEvent.click(await screen.findByRole("link", { name }));
    expect(await screen.findByRole("heading", { level: 1, name })).toBeVisible();
    expect(screen.getByText("Fixture Payments", { exact: true })).toBeVisible();
  }
  expect(screen.getByRole("link", { name: "grievance@example.test" })).toHaveAttribute(
    "href",
    "mailto:grievance@example.test",
  );
  expect(visited).toEqual([]);
});

it("validates a complaint, submits it and refreshes the agent's status list", async () => {
  const url = "http://localhost:3001/portal/support/v1/tickets";
  const reference = "4cd458d0-f353-4d26-914c-33fdd4054a6d";
  const ticket = {
    reference,
    subject: "Settlement query",
    status: "open",
    serviceCode: null,
    transactionRef: null,
    createdAt: "2026-11-21T10:00:00Z",
    updatedAt: "2026-11-21T10:00:00Z",
  };
  const repliedTicket = {
    reference: "7d3e9f10-4b1a-4c9e-9d2a-111111111111",
    subject: "Replied query",
    status: "resolved",
    serviceCode: null,
    transactionRef: null,
    createdAt: "2026-11-20T09:00:00Z",
    updatedAt: "2026-11-21T11:30:00Z",
  };
  const submit = vi.fn();
  let submitted = false;
  server.use(
    http.get(url, () =>
      HttpResponse.json({ items: submitted ? [ticket, repliedTicket] : [], hasMore: false }),
    ),
    http.post(url, async ({ request }) => {
      submit(await request.json());
      submitted = true;
      return HttpResponse.json(ticket, { status: 201 });
    }),
  );
  fixture(runtimeWithServices(), "/support", {
    ...config,
    brand: {
      support: {
        phone: "+12025550100",
        email: "support@example.test",
        whatsApp: "+12025550101",
        hours: "Weekdays, 9 am to 6 pm IST",
      },
    },
  });
  const main = within(await screen.findByRole("main"));
  expect(await main.findByRole("heading", { name: "Help & support" })).toBeVisible();
  expect(main.getByRole("link", { name: "+12025550100" })).toHaveAttribute(
    "href",
    "tel:+12025550100",
  );
  expect(main.getByRole("link", { name: "+12025550101" })).toHaveAttribute(
    "href",
    "https://wa.me/12025550101",
  );
  expect(main.getByText("Weekdays, 9 am to 6 pm IST")).toBeVisible();
  const faq = main.getByText("Settlement", { selector: "summary" });
  fireEvent.click(faq);
  expect(faq.closest("details")).toHaveAttribute("open");
  expect(await main.findByText("No complaints on this page")).toBeVisible();
  fireEvent.click(main.getByRole("button", { name: "Submit complaint" }));
  expect(main.getByText("Enter at least 3 characters.")).toBeVisible();
  expect(submit).not.toHaveBeenCalled();
  fireEvent.change(main.getByRole("textbox", { name: /^Subject/ }), {
    target: { value: " Settlement query " },
  });
  fireEvent.change(main.getByRole("textbox", { name: /^Description/ }), {
    target: { value: " The bank credit has not arrived. " },
  });
  fireEvent.click(main.getByRole("button", { name: "Submit complaint" }));
  expect(await main.findByText(/Complaint submitted/)).toHaveTextContent(reference);
  expect(submit).toHaveBeenCalledWith({
    subject: "Settlement query",
    description: "The bank credit has not arrived.",
  });
  expect(await main.findByText("Open", { exact: true })).toBeVisible();
  expect(main.getByText(`Reference ${reference}`)).toBeVisible();
  const openItem = main.getByText("Settlement query").closest("li")!;
  expect(within(openItem).queryByText(/Updated/)).toBeNull();
  const repliedItem = main.getByText("Replied query").closest("li")!;
  expect(within(repliedItem).getByText(/Updated .* IST/)).toBeVisible();
  expect(main.getByRole("textbox", { name: /^Subject/ })).toHaveValue("");
  expect(main.getByRole("link", { name: "Privacy policy" })).toHaveAttribute(
    "href",
    "/legal/privacy",
  );
});

it("preserves a complaint draft if the submission fails", async () => {
  const url = "http://localhost:3001/portal/support/v1/tickets";
  server.use(
    http.get(url, () => HttpResponse.json({ items: [], hasMore: false })),
    http.post(url, () =>
      HttpResponse.json(
        { code: "RATE_LIMITED", detail: "Too many requests." },
        { status: 429, headers: { "Retry-After": "60" } },
      ),
    ),
  );
  fixture(runtimeWithServices(), "/support");
  const subject = await screen.findByRole("textbox", { name: /^Subject/ });
  fireEvent.change(subject, { target: { value: "Settlement query" } });
  fireEvent.change(screen.getByRole("textbox", { name: /^Description/ }), {
    target: { value: "The bank credit has not arrived." },
  });
  fireEvent.click(screen.getByRole("button", { name: "Submit complaint" }));
  const outcome = await screen.findByRole("alertdialog", { name: "Request failed" });
  expect(outcome).toHaveAccessibleDescription("Too many requests.");
  fireEvent.click(within(outcome).getByRole("button", { name: "Close" }));
  const form = within(subject.closest("form")!);
  expect(await form.findByRole("alert")).toHaveTextContent("Too many requests.");
  expect(subject).toHaveValue("Settlement query");
});

const tile = (code: "recharge" | "settlement" | "aeps", available: boolean) => ({
  code,
  titleKey: `services.${code}`,
  icon: "smartphone",
  route: `/${code}`,
  remote: code,
  available,
  incident: null,
});
const serveTiles = (...tiles: ReturnType<typeof tile>[]) =>
  server.use(http.get(homeUrl, () => HttpResponse.json({ ...home, tiles })));

it.each([
  ["switched off for this agent", [tile("recharge", false), tile("settlement", true)], false],
  ["switched off for everyone", [tile("settlement", true)], true],
])("hides a service %s and explains a direct link", async (_case, tiles, hasReports) => {
  serveTiles(...tiles);
  // The server marks a tile unavailable exactly when the agent does not hold it.
  if (!hasReports)
    server.use(
      http.get("http://localhost:3001/portal/auth/v1/me", () =>
        HttpResponse.json({
          id: "fixture",
          mobile: "9000000001",
          name: "Fictional Agent",
          role: "agent",
          entitlements: [{ serviceCode: "settlement", enabled: true }],
          required: [],
          agentCode: "10000001",
          moneyBlockedUntil: null,
        }),
      ),
    );
  fixture(runtimeWithServices(), "/recharge");
  const message = await screen.findByTestId("service-unavailable");
  expect(message).toHaveTextContent("This service is not available. Contact support.");
  expect(within(message).getByRole("heading", { level: 1, name: "Recharge" })).toBeVisible();
  expect(screen.getByTestId("service-unavailable-support")).toHaveAttribute("href", "/support");
  // Earlier payments stay in Reports while the agent still holds the entitlement.
  expect(Boolean(screen.queryByTestId("service-unavailable-reports"))).toBe(hasReports);
  expect(screen.queryByRole("heading", { name: "Remote recharge placeholder" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Services" }));
  const menu = screen.getByRole("menu", { name: "Services" });
  expect(within(menu).queryByRole("menuitem", { name: "Recharge" })).toBeNull();
  expect(within(menu).getByRole("menuitem", { name: "Settlement" })).toBeVisible();
  fireEvent.keyDown(within(menu).getByRole("menuitem", { name: "Settlement" }), { key: "Escape" });
  await waitFor(() => expect(menu).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  expect(screen.queryByRole("option", { name: "Recharge" })).toBeNull();
  expect(screen.getByRole("option", { name: "Settlement" })).toBeVisible();
});

it("keeps an earlier-payments view of a switched-off service open", async () => {
  serveTiles(tile("recharge", true));
  const runtime = {
    register: vi.fn(),
    load: vi.fn().mockResolvedValue({
      routes: {
        ...contract,
        routes: [
          {
            path: "/upi",
            lazy: async () => ({ Component: () => <h1>Remote UPI placeholder</h1> }),
          },
        ],
        services: [{ code: "upi", name: "UPI", path: "/upi", icon: "qr", entitlement: "upi" }],
      },
    }),
  };
  fixture(runtime, "/upi");
  fireEvent.click(await screen.findByTestId("service-unavailable-history"));
  expect(await screen.findByRole("heading", { name: "Remote UPI placeholder" })).toBeVisible();
  expect(screen.queryByTestId("service-unavailable")).toBeNull();
});

it("leaves an open page mounted when its service is switched off meanwhile", async () => {
  let tiles = [tile("recharge", true)];
  const loads = vi.fn();
  server.use(
    http.get(homeUrl, () => {
      loads();
      return HttpResponse.json({ ...home, tiles });
    }),
  );
  fixture(runtimeWithServices(), "/recharge");
  expect(await screen.findByRole("heading", { name: "Remote recharge placeholder" })).toBeVisible();
  await waitFor(() => expect(loads).toHaveBeenCalledOnce());
  tiles = [tile("settlement", true)];
  act(() => {
    window.dispatchEvent(new Event("focus"));
  });
  await waitFor(() => expect(loads).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByRole("button", { name: "Services" }));
  const menu = screen.getByRole("menu", { name: "Services" });
  await waitFor(() =>
    expect(within(menu).queryByRole("menuitem", { name: "Recharge" })).toBeNull(),
  );
  expect(screen.queryByTestId("service-unavailable")).toBeNull();
});

it("explains a switched-off service in Hindi", async () => {
  setLanguage("hi");
  try {
    serveTiles(tile("settlement", true));
    fixture(runtimeWithServices(), "/recharge");
    expect(
      await screen.findByText("यह सेवा उपलब्ध नहीं है। सहायता टीम से संपर्क करें।"),
    ).toBeVisible();
  } finally {
    act(() => setLanguage("en"));
  }
});

it("shows registrable and unloaded services in mobile navigation and search", async () => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: media.includes("max-width"),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
  const runtime = {
    register: vi.fn(),
    load: vi.fn(async (id: string) => {
      if (id === "dashboard/routes")
        return {
          routes: {
            ...contract,
            services: contract.services.filter(({ code }) => code !== "credit"),
          },
        };
      throw new Error("remote failed");
    }),
  };
  fixture(runtime, "/dashboard", {
    ...config,
    remotes: { ...config.remotes, credit: "https://credit.example.test/mf-manifest.json" },
  });
  const nav = await screen.findByRole("navigation", { name: "Bottom navigation" });
  fireEvent.click(within(nav).getByRole("button", { name: "Services" }));
  const sheet = screen.getByRole("dialog", { name: /^Services$/ });
  expect(within(sheet).getByRole("menuitem", { name: "AePS" })).toHaveAttribute("href", "/aeps");
  expect(
    within(sheet).getByRole("menuitem", { name: /Wallet top-up Temporarily unavailable/ }),
  ).toHaveAttribute("href", "/credit");
  fireEvent.click(within(sheet).getByRole("button", { name: "Close services" }));
  await waitFor(() => expect(sheet).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
  const drawer = screen.getByRole("dialog", { name: "Navigation" });
  expect(within(drawer).getByRole("link", { name: "AePS" })).toHaveAttribute("href", "/aeps");
  expect(
    within(drawer).getByRole("link", { name: /Wallet top-up Temporarily unavailable/ }),
  ).toHaveAttribute("href", "/credit");
  fireEvent.click(within(drawer).getByRole("button", { name: "Close navigation" }));
  await waitFor(() => expect(drawer).not.toBeInTheDocument());
  fireEvent.click(within(nav).getByRole("button", { name: "Search" }));
  expect(screen.getByRole("option", { name: "AePS" })).toBeVisible();
  fireEvent.click(screen.getByRole("option", { name: /Wallet top-up.*Temporarily unavailable/ }));
  expect(await screen.findByRole("heading", { name: "This page could not load" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
});

it("prefills service and transaction ID from Reports, saves the verified reference and opens the remarks thread", async () => {
  const url = "http://localhost:3001/portal/support/v1/tickets";
  const submit = vi.fn();
  const append = vi.fn();
  const transaction = {
    serviceCode: "settlement",
    transactionRef: "12d5bb6e-4d8a-4fce-8a80-a387269f65d6",
    amount: 10000,
    status: "success",
    createdAt: "2026-11-21T10:00:00Z",
  };
  const ticket = {
    reference: "complaint-one",
    subject: "Payment query",
    status: "in_review",
    serviceCode: transaction.serviceCode,
    transactionRef: transaction.transactionRef,
    createdAt: transaction.createdAt,
    updatedAt: "2026-11-21T10:30:00Z",
  };
  const description = "Payment has not arrived.";
  const detail = {
    ...ticket,
    description,
    transaction,
    remarks: [
      {
        id: 1,
        authorKind: "staff",
        staffName: "Support officer",
        text: "We are investigating.",
        createdAt: ticket.updatedAt,
      },
    ],
  };
  server.use(
    // Switched off since: the earlier payment can still be looked up.
    http.get("http://localhost:3001/portal/auth/v1/me", () =>
      HttpResponse.json({
        id: "fixture",
        mobile: "9000000001",
        name: "Fictional Agent",
        role: "agent",
        entitlements: [{ serviceCode: "settlement", enabled: false }],
        required: [],
        agentCode: "10000001",
        moneyBlockedUntil: null,
      }),
    ),
    http.get(
      `http://localhost:3001/portal/support/v1/transactions/settlement/${transaction.transactionRef}`,
      () => HttpResponse.json(transaction),
    ),
    http.get(url, () => HttpResponse.json({ items: [ticket], hasMore: false })),
    http.get(`${url}/:id`, () => HttpResponse.json(detail)),
    http.post(`${url}/:id/remarks`, async ({ request }) => {
      append(await request.json());
      return HttpResponse.json(
        {
          ...detail,
          remarks: [
            ...detail.remarks,
            {
              id: 2,
              authorKind: "agent",
              staffName: null,
              text: "Still waiting.",
              createdAt: ticket.updatedAt,
            },
          ],
        },
        { status: 201 },
      );
    }),
    http.post(url, async ({ request }) => {
      submit(await request.json());
      return HttpResponse.json(ticket, { status: 201 });
    }),
  );
  fixture(
    runtimeWithServices(),
    `/support?reference=${transaction.transactionRef}&service=settlement&description=DO_NOT_PREFILL&amount=12345`,
  );
  expect(await screen.findByTestId("support-transaction-id-input")).toHaveValue(
    transaction.transactionRef,
  );
  expect(screen.getByRole("combobox", { name: "Service" })).toHaveValue("Settlement");
  expect(screen.getByTestId("support-description-input")).toHaveValue("");
  fireEvent.change(screen.getByTestId("support-subject-input"), {
    target: { value: ticket.subject },
  });
  fireEvent.change(screen.getByTestId("support-description-input"), {
    target: { value: description },
  });
  fireEvent.click(screen.getByTestId("support-ticket-submit"));
  expect(submit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId("support-transaction-lookup"));
  expect(await screen.findByTestId("support-transaction-summary")).toHaveTextContent("100");
  fireEvent.click(screen.getByTestId("support-ticket-submit"));
  await waitFor(() =>
    expect(submit).toHaveBeenCalledWith({
      subject: ticket.subject,
      description,
      serviceCode: "settlement",
      transactionRef: transaction.transactionRef,
    }),
  );
  const entry = within(screen.getByTestId(`support-ticket-row-${ticket.reference}`));
  expect(entry.getByRole("button", { name: "Copy complaint reference" })).toBeVisible();
  expect(entry.getByTestId("support-ticket-escalate")).toHaveAttribute("href", "/legal/grievance");
  fireEvent.click(entry.getByTestId(`support-ticket-view-${ticket.reference}`));
  expect(await entry.findByTestId("support-remark-1")).toHaveTextContent("We are investigating.");
  fireEvent.change(entry.getByTestId("support-remark-input"), {
    target: { value: "  Still waiting.  " },
  });
  fireEvent.click(entry.getByTestId("support-remark-submit"));
  await waitFor(() => expect(append).toHaveBeenCalledWith({ text: "Still waiting." }));
  expect(await entry.findByTestId("support-remark-2")).toHaveTextContent("Still waiting.");
});

it("retains the reference as general complaint context for credit requests", async () => {
  fixture(runtimeWithServices(), "/support?reference=request-one&service=credit");
  expect(await screen.findByTestId("support-description-input")).toHaveValue(
    "Service: credit. Reference: request-one.",
  );
  expect(screen.queryByTestId("support-transaction-id-input")).not.toBeInTheDocument();
});

it("ignores unsupported complaint context and arbitrary description URL parameters", async () => {
  server.use(
    http.get("http://localhost:3001/portal/support/v1/tickets", () =>
      HttpResponse.json({ items: [], hasMore: false }),
    ),
  );
  fixture(
    runtimeWithServices(),
    "/support?reference=valid-id&service=unknown&description=DO_NOT_PREFILL",
  );
  expect(await screen.findByRole("textbox", { name: /^Description/ })).toHaveValue("");
});

it("pins favourites in the mobile launcher, shows Favourites and Most used groups, and supports keyboard", async () => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: media.includes("max-width"),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
  server.use(
    http.get(summaryUrl, () =>
      HttpResponse.json({
        serviceMix: [
          { service: "bc", count: 25 },
          { service: "settlement", count: 8 },
          { service: "unentitled", count: 99 },
        ],
      }),
    ),
  );
  fixture(runtimeWithServices());
  const nav = await screen.findByRole("navigation", { name: "Bottom navigation" });
  fireEvent.click(within(nav).getByRole("button", { name: "Services" }));
  const sheet = screen.getByRole("dialog", { name: /^Services$/ });

  const mostUsed = await within(sheet).findByRole("group", { name: "Most used" });
  expect(
    within(mostUsed)
      .getAllByRole("menuitem")
      .map((item) => item.textContent),
  ).toEqual(["Money transfer", "Settlement"]);
  expect(within(sheet).queryByRole("group", { name: "Favourites" })).toBeNull();
  expect(within(sheet).queryByRole("menuitem", { name: "unentitled" })).toBeNull();

  const rechargeItem = within(sheet).getByRole("menuitem", { name: /^Recharge$/ });
  rechargeItem.focus();
  fireEvent.keyDown(rechargeItem, { key: "ArrowDown" });
  expect(within(sheet).getByRole("menuitem", { name: /^Bill payments$/ })).toHaveFocus();

  const rechargeStar = within(rechargeItem.parentElement!).getByRole("button", {
    name: "Add to favourites",
  });
  expect(rechargeStar).toHaveAttribute("aria-pressed", "false");
  expect(rechargeStar.tabIndex).not.toBe(-1);
  fireEvent.click(rechargeStar);

  const favGroup = within(sheet).getByRole("group", { name: "Favourites" });
  expect(within(favGroup).getByRole("menuitem", { name: /^Recharge$/ })).toBeVisible();
  expect(within(favGroup).getByRole("button", { name: "Remove from favourites" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  fireEvent.click(within(sheet).getByRole("button", { name: "Close services" }));
  await waitFor(() => expect(sheet).not.toBeInTheDocument());

  // Persists per agent across re-mount
  cleanup();
  fixture(runtimeWithServices());
  const navReloaded = await screen.findByRole("navigation", { name: "Bottom navigation" });
  fireEvent.click(within(navReloaded).getByRole("button", { name: "Services" }));
  const reloadedSheet = screen.getByRole("dialog", { name: /^Services$/ });
  expect(
    within(within(reloadedSheet).getByRole("group", { name: "Favourites" })).getByRole("menuitem", {
      name: /^Recharge$/,
    }),
  ).toBeVisible();
});

it("orders services by favourites then 7-day usage in command search when query is empty", async () => {
  localStorage.setItem(
    "rd-service-favourites:fixture",
    JSON.stringify(["unentitled-code", "settlement", "bbps"]),
  );
  server.use(
    http.get(summaryUrl, () =>
      HttpResponse.json({
        serviceMix: [
          { service: "bc", count: 40 },
          { service: "recharge", count: 15 },
          { service: "bbps", count: 90 },
          { service: "unentitled-code", count: 200 },
        ],
      }),
    ),
  );
  fixture(runtimeWithServices());
  const searchButton = await screen.findByRole("button", { name: "Search" });
  fireEvent.click(searchButton);
  const palette = screen.getByRole("dialog", { name: "Search commands" });
  const servicesGroup = await within(palette).findByRole("group", { name: "Services" });
  const names = within(servicesGroup)
    .getAllByRole("option")
    .map((option) => option.textContent);
  expect(names.slice(0, 4)).toEqual(["Settlement", "Bill payments", "Money transfer", "Recharge"]);
  expect(names).not.toContain("unentitled-code");
});

it("keeps favourites-only order while summary loads, settles once, and ignores background refetches in shell", async () => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: media.includes("max-width"),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
  localStorage.setItem("rd-service-favourites:fixture", JSON.stringify(["bbps"]));
  let resolveFirst!: () => void;
  const firstPending = new Promise<void>((resolve) => {
    resolveFirst = resolve;
  });
  let summaryCalls = 0;
  let dispatchRefetch!: () => void;
  function DashboardProbe() {
    const store = useStore();
    dispatchRefetch = () =>
      store.dispatch(api.util.invalidateTags([{ type: "Transaction", id: "LIST" }]));
    return <h1>Remote dashboard placeholder</h1>;
  }
  const probeContract: RemoteRoutes = {
    ...contract,
    routes: [
      { path: "/dashboard", lazy: async () => ({ Component: DashboardProbe }) },
      ...contract.routes.filter((route) => route.path !== "/dashboard"),
    ],
  };
  const runtime = { register: vi.fn(), load: vi.fn().mockResolvedValue({ routes: probeContract }) };
  server.use(
    http.get(summaryUrl, async () => {
      summaryCalls += 1;
      if (summaryCalls === 1) {
        await firstPending;
        return HttpResponse.json({
          serviceMix: [
            { service: "bc", count: 25 },
            { service: "settlement", count: 8 },
          ],
        });
      }
      return HttpResponse.json({
        serviceMix: [{ service: "recharge", count: 99 }],
      });
    }),
  );

  fixture(runtime);
  const nav = await screen.findByRole("navigation", { name: "Bottom navigation" });
  fireEvent.click(within(nav).getByRole("button", { name: "Services" }));
  const pendingSheet = screen.getByRole("dialog", { name: /^Services$/ });
  expect(
    within(within(pendingSheet).getByRole("group", { name: "Favourites" }))
      .getAllByRole("menuitem")
      .map((item) => item.textContent),
  ).toEqual(["Bill payments"]);
  expect(within(pendingSheet).queryByRole("group", { name: "Most used" })).toBeNull();
  expect(
    within(within(pendingSheet).getByRole("group", { name: "More services" }))
      .getAllByRole("menuitem")
      .slice(0, 3)
      .map((item) => item.textContent),
  ).toEqual(["Recharge", "Money transfer", "Settlement"]);
  fireEvent.click(within(pendingSheet).getByRole("button", { name: "Close services" }));
  await waitFor(() => expect(pendingSheet).not.toBeInTheDocument());

  resolveFirst();
  await waitFor(() => expect(summaryCalls).toBe(1));
  fireEvent.click(within(nav).getByRole("button", { name: "Services" }));
  const settledSheet = screen.getByRole("dialog", { name: /^Services$/ });
  const mostUsed = await within(settledSheet).findByRole("group", { name: "Most used" });
  expect(
    within(mostUsed)
      .getAllByRole("menuitem")
      .map((item) => item.textContent),
  ).toEqual(["Money transfer", "Settlement"]);
  fireEvent.click(within(settledSheet).getByRole("button", { name: "Close services" }));
  await waitFor(() => expect(settledSheet).not.toBeInTheDocument());

  act(() => dispatchRefetch());
  await waitFor(() => expect(summaryCalls).toBe(2));

  fireEvent.click(within(nav).getByRole("button", { name: "Services" }));
  const refetchedSheet = screen.getByRole("dialog", { name: /^Services$/ });
  expect(
    within(within(refetchedSheet).getByRole("group", { name: "Most used" }))
      .getAllByRole("menuitem")
      .map((item) => item.textContent),
  ).toEqual(["Money transfer", "Settlement"]);
  fireEvent.click(within(refetchedSheet).getByRole("button", { name: "Close services" }));
  await waitFor(() => expect(refetchedSheet).not.toBeInTheDocument());

  fireEvent.click(within(nav).getByRole("button", { name: "Search" }));
  const palette = screen.getByRole("dialog", { name: "Search commands" });
  const servicesGroup = within(palette).getByRole("group", { name: "Services" });
  expect(
    within(servicesGroup)
      .getAllByRole("option")
      .slice(0, 4)
      .map((option) => option.textContent),
  ).toEqual(["Bill payments", "Money transfer", "Settlement", "Recharge"]);
});

it("falls back to favourites then catalogue order in shell when summary errors", async () => {
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: media.includes("max-width"),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
  localStorage.setItem("rd-service-favourites:fixture", JSON.stringify(["settlement"]));
  server.use(http.get(summaryUrl, () => HttpResponse.json({}, { status: 500 })));

  fixture(runtimeWithServices());
  const outcome = await screen.findByRole("alertdialog", { name: "Request failed" });
  fireEvent.click(within(outcome).getByRole("button", { name: "Close" }));
  const nav = await screen.findByRole("navigation", { name: "Bottom navigation" });
  fireEvent.click(within(nav).getByRole("button", { name: "Services" }));
  const sheet = screen.getByRole("dialog", { name: /^Services$/ });
  await within(sheet).findByRole("group", { name: "Favourites" });
  expect(within(sheet).queryByRole("group", { name: "Most used" })).toBeNull();
  expect(
    within(within(sheet).getByRole("group", { name: "More services" }))
      .getAllByRole("menuitem")
      .slice(0, 2)
      .map((item) => item.textContent),
  ).toEqual(["Recharge", "Bill payments"]);
  fireEvent.click(within(sheet).getByRole("button", { name: "Close services" }));
  await waitFor(() => expect(sheet).not.toBeInTheDocument());

  fireEvent.click(within(nav).getByRole("button", { name: "Search" }));
  const palette = screen.getByRole("dialog", { name: "Search commands" });
  expect(
    within(within(palette).getByRole("group", { name: "Services" }))
      .getAllByRole("option")
      .slice(0, 4)
      .map((option) => option.textContent),
  ).toEqual(["Settlement", "Recharge", "Bill payments", "Money transfer"]);
});

it("asks before signing out while a leave guard is active and ignores Escape and backdrop", async () => {
  const logout = vi.fn(() => HttpResponse.json({ status: "ok" }));
  server.use(
    http.post("http://localhost:3001/portal/auth/v1/logout", logout),
    http.get("http://localhost:3001/portal/auth/v1/captcha", () =>
      HttpResponse.json({
        id: "fixture",
        image:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
        length: 5,
        expiresIn: 120,
      }),
    ),
  );
  function GuardedDashboard() {
    const formGuard = useLeaveGuard(true, {
      title: "Leave this form?",
      message: "Your entered details will be lost.",
    });
    const qrGuard = useLeaveGuard(true, {
      title: "QR is still live",
      message: "This UPI QR is still live and the customer's payment may still arrive.",
    });
    return (
      <>
        <h1>Guarded dashboard</h1>
        {formGuard}
        {qrGuard}
      </>
    );
  }
  const runtime = {
    register: vi.fn(),
    load: vi.fn().mockResolvedValue({
      routes: {
        ...contract,
        routes: [
          { path: "/dashboard", lazy: async () => ({ Component: GuardedDashboard }) },
          ...contract.routes.slice(1),
        ],
      },
    }),
  };
  fixture(runtime);
  expect(await screen.findByRole("heading", { name: "Guarded dashboard" })).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: /Account menu for Fictional Agent/ }));
  fireEvent.click(within(screen.getByRole("menu", { name: "Account" })).getByText("Sign out"));

  const dialog = await screen.findByRole("dialog", { name: "Sign out anyway?" });
  expect(dialog).toHaveTextContent(
    "This UPI QR is still live and the customer's payment may still arrive.",
  );
  expect(logout).not.toHaveBeenCalled();

  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.getByRole("dialog", { name: "Sign out anyway?" })).toBeVisible();
  const backdrop = document.querySelector(".MuiBackdrop-root");
  if (backdrop) fireEvent.click(backdrop);
  expect(screen.getByRole("dialog", { name: "Sign out anyway?" })).toBeVisible();

  fireEvent.click(within(dialog).getByRole("button", { name: "Stay" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog", { name: "Sign out anyway?" })).toBeNull(),
  );
  expect(logout).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: /Account menu for Fictional Agent/ }));
  fireEvent.click(within(screen.getByRole("menu", { name: "Account" })).getByText("Sign out"));
  const confirm = await screen.findByRole("dialog", { name: "Sign out anyway?" });
  fireEvent.click(within(confirm).getByRole("button", { name: "Sign out" }));

  expect(await screen.findByLabelText(/Captcha answer/)).toBeVisible();
  expect(logout).toHaveBeenCalledTimes(1);
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(false);
});

it("shows all complaint field errors on empty submit, focuses subject, and maps server fieldErrors", async () => {
  const url = "http://localhost:3001/portal/support/v1/tickets";
  server.use(
    http.get(url, () => HttpResponse.json({ items: [], hasMore: false })),
    http.post(url, () =>
      HttpResponse.json(
        {
          code: "VALIDATION_ERROR",
          detail: "Check the form fields.",
          fieldErrors: { description: "Include the UTR number" },
        },
        { status: 422 },
      ),
    ),
  );
  fixture(runtimeWithServices(), "/support");
  const subjectInput = await screen.findByLabelText(/Subject/, {}, { timeout: 5000 });
  fireEvent.click(screen.getByRole("button", { name: "Submit complaint" }));
  expect(await screen.findByText("Enter at least 3 characters.")).toBeVisible();
  expect(screen.getByText("Enter at least 10 characters.")).toBeVisible();
  expect(document.activeElement).toBe(subjectInput);

  fireEvent.change(subjectInput, { target: { value: "Payout issue" } });
  fireEvent.change(screen.getByLabelText(/Description/), {
    target: { value: "My payout is stuck since morning" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Submit complaint" }));
  expect(await screen.findByText("Include the UTR number")).toBeVisible();
  expect(document.activeElement).toBe(screen.getByLabelText(/Description/));
});
