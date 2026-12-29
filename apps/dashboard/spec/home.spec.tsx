import { afterEach, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { useStore } from "react-redux";
import { apiUrl, open } from "./harness";
import { api, subscribeApiErrors, type GetHomeApiResponse } from "@rd/api-client";
import { istRange } from "@rd/history";
import { setLanguage } from "@rd/ui";
import { Component } from "../src/DashboardPage";
import { Component as Profile } from "../src/ProfilePage";

afterEach(() => {
  localStorage.clear();
});

it("masks the available wallet balance by default and reveals on toggle, showing services, notices and the last five transactions", async () => {
  await open(Component, { auth: "settlement-not-enabled" });
  const balanceRegion = screen.getByRole("region", { name: "Wallet balance" });
  expect(await within(balanceRegion).findByText("₹ ••••")).toBeVisible();
  expect(balanceRegion).not.toHaveTextContent("12,480.50");
  expect(screen.queryByText("Held ₹20.00")).toBeNull();
  fireEvent.click(within(balanceRegion).getByRole("button", { name: "Show balance" }));
  expect(await screen.findByText("Held ₹20.00")).toBeVisible();
  expect(balanceRegion).toHaveTextContent("₹12,480.50");
  expect(await screen.findByRole("link", { name: "Review transactions" })).toHaveAttribute(
    "href",
    "/statement",
  );
  const { from, to } = istRange("today");
  expect(screen.getByRole("heading", { name: "Home", level: 1 })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Today's statement" })).toHaveAttribute(
    "href",
    `/statement?from=${from}&to=${to}`,
  );
  expect(screen.getByText(/Good (morning|afternoon|evening), Fictional/)).toBeVisible();
  expect(screen.getByRole("region", { name: "Start a transaction" })).toBeVisible();
  const notices = within(screen.getByRole("region", { name: "Notices" }));
  expect(await notices.findByRole("img", { name: "Warning" })).toBeVisible();
  expect(notices.getAllByRole("img", { name: "Unread" })).toHaveLength(3);
  expect(notices.getByText("1 hour ago")).toBeVisible();
  expect(notices.queryByRole("button", { name: /mark all read/i })).toBeNull();
  const table = within(await screen.findByRole("table", { name: "Recent transactions" }));
  expect(table.getAllByRole("row")).toHaveLength(6);
  expect(table.getAllByText("Success").length).toBeGreaterThanOrEqual(1);
  expect(table.getAllByRole("button", { name: "Invoice" })).toHaveLength(5);
  expect(await table.findAllByText("•••• 5678")).toHaveLength(2);
  expect(table.queryByText("1200345678")).toBeNull();
  expect(table.getAllByRole("button", { name: "Copy transaction ID" })).toHaveLength(5);
  expect(screen.getByRole("link", { name: "Open in Reports" })).toHaveAttribute("href", "/reports");
  expect(screen.getByRole("link", { name: "Load wallet" })).toHaveAttribute("href", "/credit");
  const addMoney = screen.getByRole("link", { name: "Add money" });
  expect(addMoney).toHaveAttribute("href", "/credit");
  expect(addMoney).toHaveTextContent("Add money");
  expect(screen.getByText("Held ₹20.00")).toBeVisible();
  expect(screen.getByRole("heading", { name: /Critical notice\. AePS paused/i })).toBeVisible();
  // A switched-off service is not offered for new business.
  expect(screen.queryByRole("button", { name: /^Settlement/ })).toBeNull();
  expect(screen.queryByText("Not enabled")).toBeNull();
  expect(screen.queryByText(/Not enabled for your account/)).toBeNull();
  const critical = within(screen.getByRole("region", { name: "Critical notices" }));
  expect(critical.queryByRole("link", { name: /AePS/i })).toBeNull();
});

it("uses the Hindi afternoon greeting and service access link on Home", async () => {
  vi.setSystemTime(new Date("2026-12-20T09:30:00Z"));
  setLanguage("hi");
  try {
    await open(Component, { auth: "settlement-not-enabled" });
    expect(await screen.findByText(/नमस्कार, Fictional/)).toBeVisible();
    expect(screen.getByTestId("home-service-access-support")).toHaveTextContent(
      "सेवा चालू कराने के लिए सहायता टीम से संपर्क करें",
    );
    expect(screen.queryByTestId("service-shortcut-tag-settlement")).toBeNull();
  } finally {
    act(() => setLanguage("en"));
    vi.useRealTimers();
  }
});

it("shows mobile shortcuts and opens a receipt from the filtered recent list", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(max-width:899.95px)",
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const trigger = document.createElement("button");
  trigger.setAttribute("data-home-services-trigger", "");
  const openServices = vi.fn();
  trigger.addEventListener("click", openServices);
  document.body.append(trigger);
  try {
    await open(Component, { auth: "settlement-not-enabled" });
    const services = screen.getByRole("region", { name: "Start a transaction" });
    const all = await within(services).findByRole("button", { name: "All services" });
    expect(within(services).getAllByRole("button")).toHaveLength(8);
    expect(within(services).queryByRole("button", { name: /^Settlement/ })).toBeNull();
    fireEvent.click(all);
    expect(openServices).toHaveBeenCalledOnce();

    const hero = screen.getByRole("region", { name: "Today at a glance" });
    expect(getComputedStyle(hero).color).toBe("var(--rd-p-navigation-active-text)");
    expect(within(hero).getByText("Fictional Agent")).toBeVisible();
    expect(within(hero).getByRole("link", { name: "Add money" })).toHaveAttribute(
      "href",
      "/credit",
    );
    expect(within(hero).queryByText("92.5%")).toBeNull();
    const recent = await screen.findByRole("list", { name: "Recent transactions" });
    const sections = [
      hero,
      services,
      screen.getByRole("region", { name: "Updates" }),
      recent,
      screen.getByRole("region", { name: "Notices" }),
      screen.getByRole("region", { name: "Volume, last 7 days" }),
      screen.getByRole("region", { name: "Service mix, last 7 days" }),
    ];
    for (const [index, previous] of sections.slice(0, -1).entries()) {
      expect(previous.compareDocumentPosition(sections[index + 1])).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    }
    expect(within(services).getByRole("button", { name: /^Recharge/ })).toBeEnabled();
    expect(within(services).queryByText("Not enabled")).toBeNull();
    expect(
      within(screen.getByRole("region", { name: "Notices" })).queryByText("AePS paused"),
    ).toBeNull();
    const rows = within(recent);
    expect(rows.getAllByRole("button", { name: "Details" })).toHaveLength(5);
    expect(rows.queryByRole("button", { name: "Copy transaction ID" })).toBeNull();
    expect(rows.queryByRole("button", { name: "Invoice" })).toBeNull();
    expect(recent).not.toHaveTextContent(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i);
    expect(screen.queryByRole("tab", { name: /^Pending/ })).toBeNull();
    const [row] = await rows.findAllByRole("button", { name: /•••• 5678 ·/ });
    fireEvent.click(row);
    const print = await screen.findByRole("button", { name: "Print" });
    expect(print).toBeEnabled();
    expect(
      within(screen.getByRole("dialog", { name: "Payment receipt" })).getByRole("button", {
        name: "Print",
      }),
    ).toBe(print);
  } finally {
    trigger.remove();
    vi.unstubAllGlobals();
  }
});

it("renders the summary KPIs and accessible seven-day charts without success rate or pending/failed stats", async () => {
  await open(Component);
  await waitFor(() =>
    expect(screen.getByRole("region", { name: "Today's volume" })).toHaveTextContent("₹26,348.00"),
  );
  const volume = screen.getByRole("region", { name: "Today's volume" });
  expect(volume).toHaveTextContent("22.3% vs 7-day average");
  expect(screen.getByRole("region", { name: "Transactions today" })).toHaveTextContent(
    /41.*10 vs yesterday/,
  );
  expect(screen.queryByRole("region", { name: "Success rate" })).toBeNull();
  expect(screen.queryByText(/\d+\s+pending/i)).toBeNull();
  expect(screen.queryByText(/\d+\s+failed/i)).toBeNull();
  expect(screen.getByRole("img", { name: "Today's volume trend, 7 data points" })).toBeVisible();
  expect(
    await screen.findByRole("img", { name: "Volume, last 7 days (IST), 7 data points" }),
  ).toBeVisible();
  expect(await screen.findAllByRole("meter")).toHaveLength(5);
});

it("does not show pending or failed review links on home", async () => {
  await open(Component, { auth: "settlement-not-enabled" });
  await screen.findByRole("region", { name: "Recent transactions" });
  expect(screen.queryByRole("link", { name: /^Review .* ·/ })).toBeNull();
});

it("masks the number from the IST report row and opens the matching invoice", async () => {
  const id = "00000000-0000-4000-8001-000000000036";
  const createdAt = "2026-11-18T18:40:00Z";
  const number = "9999001234";
  const item = { id, service: "recharge", amount: 20_000, state: "success", createdAt } as const;
  await open(Component, {
    handlers: [
      http.get(`${apiUrl}/portal/dashboard/v1/home`, () =>
        HttpResponse.json<GetHomeApiResponse>({
          tiles: [],
          banners: [],
          notices: [],
          recentTransactions: [item],
        }),
      ),
      http.get(`${apiUrl}/portal/reports/v1/reports`, ({ request }) => {
        const params = new URL(request.url).searchParams;
        expect(params.get("service")).toBe("recharge");
        expect(params.get("from")).toBe("2026-11-19");
        expect(params.get("to")).toBe("2026-11-19");
        return HttpResponse.json({ items: [{ ...item, number }], nextCursor: null });
      }),
    ],
  });
  const table = within(await screen.findByRole("table", { name: "Recent transactions" }));
  expect(await table.findByText("•••• 1234")).toBeVisible();
  expect(table.queryByText(number)).toBeNull();
  expect(table.getByText("00:10")).toBeVisible();
  expect(table.getByText(id)).toBeVisible();
  fireEvent.click(table.getByRole("button", { name: "Invoice" }));
  expect(await screen.findByRole("button", { name: "Print" })).toBeEnabled();
  const dialog = within(screen.getByRole("dialog", { name: "Payment receipt" }));
  expect(dialog.getByText(number)).toBeVisible();
});

it("navigates to a dedicated remote tile and keeps the coming-soon dialog for dashboard tiles", async () => {
  const { router } = await open(Component, {
    handlers: [
      http.get(`${apiUrl}/portal/dashboard/v1/home`, () =>
        HttpResponse.json<GetHomeApiResponse>({
          tiles: [
            {
              code: "recharge",
              titleKey: "services.recharge",
              icon: "smartphone",
              route: "/recharge",
              remote: "recharge",
              available: true,
              incident: null,
            },
            {
              code: "aeps",
              titleKey: "services.aeps",
              icon: "fingerprint",
              route: "/aeps",
              remote: "dashboard",
              available: true,
              incident: null,
            },
          ],
          banners: [
            {
              id: "recharge-history",
              title: "Recharge transactions",
              body: "Review today's recharges.",
              linkRoute: "/recharge/history",
            },
          ],
          notices: [],
          recentTransactions: [],
        }),
      ),
    ],
  });
  expect(await screen.findByRole("link", { name: "Read more" })).toHaveAttribute(
    "href",
    "/recharge?tab=today",
  );
  fireEvent.click(await screen.findByRole("button", { name: /^Recharge/ }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/recharge"));
  fireEvent.click(screen.getByRole("button", { name: /^AePS/ }));
  expect(screen.getByRole("dialog", { name: "AePS" })).toBeVisible();
});

it("renders recent transactions without status filter tabs", async () => {
  await open(Component, {
    handlers: [
      http.get(`${apiUrl}/portal/dashboard/v1/home`, () =>
        HttpResponse.json({
          tiles: [],
          banners: [],
          notices: [],
          recentTransactions: [0, 1].map((index) => ({
            id: `transaction-${index}`,
            service: "recharge",
            amount: 100,
            createdAt: "2026-11-18T18:40:00Z",
            state: "success",
          })),
        }),
      ),
    ],
  });
  const table = within(await screen.findByRole("table", { name: "Recent transactions" }));
  expect(table.getAllByRole("row")).toHaveLength(3);
  expect(screen.queryByRole("tab", { name: /Pending recent/ })).toBeNull();
  expect(screen.queryByRole("tab", { name: /Failed recent/ })).toBeNull();
});

it("opens the marked shell services trigger with N or All services", async () => {
  const trigger = document.createElement("button");
  trigger.setAttribute("data-home-services-trigger", "");
  const opened = vi.fn();
  trigger.addEventListener("click", opened);
  document.body.append(trigger);
  try {
    await open(Component);
    const button = screen.getByRole("button", { name: "New transaction" });
    expect(button).toHaveAttribute("aria-keyshortcuts", "N");
    fireEvent.keyDown(document.body, { key: "n" });
    fireEvent.click(button);
    fireEvent.click(screen.getAllByRole("button", { name: "All services" })[0]);
    expect(opened).toHaveBeenCalledTimes(3);
  } finally {
    trigger.remove();
  }
});

it("uses the displayed service shortcut and ignores inputs and open dialogs", async () => {
  const { router } = await open(Component, { auth: "settlement-not-enabled" });
  const input = document.createElement("input");
  const dialog = document.createElement("div");
  dialog.setAttribute("role", "dialog");
  document.body.append(input);
  try {
    await screen.findByRole("group", { name: "Most used" });
    const recharge = await screen.findByRole("button", { name: /^Recharge/ });
    expect(recharge).toHaveAttribute("aria-keyshortcuts", "1");
    fireEvent.keyDown(input, { key: "1" });
    fireEvent.keyDown(document.body, { key: "0" });
    document.body.append(dialog);
    fireEvent.keyDown(document.body, { key: "1" });
    expect(router.state.location.pathname).toBe("/");
    dialog.remove();
    fireEvent.keyDown(document.body, { key: "1" });
    await waitFor(() => expect(router.state.location.pathname).toBe("/recharge"));
  } finally {
    input.remove();
    dialog.remove();
  }
});

it.each([
  ["en", "Register to use"],
  ["hi", "उपयोग के लिए पंजीकरण करें"],
] as const)("keeps unregistered DMT and AePS tiles open in %s", async (language, hint) => {
  setLanguage(language);
  try {
    const tile = (code: string, route: string) => ({
      code,
      titleKey: `services.${code}`,
      icon: "bank",
      route,
      remote: code === "bc" ? "dmt" : code,
      available: false,
      incident: null,
    });
    const { router } = await open(Component, {
      handlers: [
        http.get(`${apiUrl}/portal/dashboard/v1/home`, () =>
          HttpResponse.json({
            tiles: [tile("bc", "/dmt"), tile("aeps", "/aeps"), tile("pg", "/pg")],
            banners: [],
            notices: [],
            recentTransactions: [],
          }),
        ),
      ],
    });
    const dmt = await screen.findByTestId("home-service-bc");
    expect(dmt).toBeEnabled();
    expect(dmt).toHaveTextContent(hint);
    expect(screen.getByTestId("home-service-aeps")).toHaveTextContent(hint);
    expect(screen.queryByTestId("home-service-pg")).toBeNull();
    fireEvent.click(dmt);
    await waitFor(() => expect(router.state.location.pathname).toBe("/dmt"));
  } finally {
    act(() => setLanguage("en"));
  }
});

it("opens the settlement remote from the home tile", async () => {
  const { router } = await open(Component);
  fireEvent.click(await screen.findByRole("button", { name: /^Settlement/ }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/settlement"));
});

it("shows named loading states for the wallet and dashboard sections", async () => {
  await open(Component, {
    home: "loading",
    handlers: [
      http.get(`${apiUrl}/portal/dashboard/v1/dashboard/summary`, async () => {
        await delay(5000);
        return HttpResponse.json({});
      }),
    ],
  });
  expect(screen.getByRole("status", { name: "Loading services" })).toBeVisible();
  expect(screen.getByRole("status", { name: "Loading balance" })).toBeVisible();
  for (const name of [
    "Loading recent transactions",
    "Loading notices",
    "Loading volume, last 7 days",
    "Loading service mix, last 7 days",
  ]) {
    expect(screen.getByRole("status", { name })).toBeVisible();
  }
});

it("renders the empty state for every absent content section", async () => {
  await open(Component, { home: "empty" });
  expect(await screen.findByText("₹ ••••")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Show balance" }));
  expect(await screen.findByText("Held ₹0.00")).toBeVisible();
  expect(await screen.findByText("No volume in the last 7 days")).toBeVisible();
  expect(await screen.findByText("No service volume in the last 7 days")).toBeVisible();
  expect(await screen.findByText("No recent transactions")).toBeVisible();
  expect(await screen.findByText("You’re all caught up")).toBeVisible();
  expect(screen.queryByText("No updates")).toBeNull();
  expect(screen.queryByRole("region", { name: "Updates" })).toBeNull();
});

it("recovers from a home server error with retry", async () => {
  const onError = vi.fn();
  const unsubscribe = subscribeApiErrors(onError);
  try {
    await open(Component, { home: "server-error" });
    expect(await screen.findByText("Dashboard unavailable", {}, { timeout: 3000 })).toBeVisible();
    const retry = within(screen.getByRole("region", { name: "Start a transaction" })).getByRole(
      "button",
      {
        name: "Retry",
      },
    );
    expect(
      within(screen.getByRole("region", { name: "Notices" })).getByRole("button", {
        name: "Retry",
      }),
    ).toBeEnabled();
    expect(await screen.findByText("₹ ••••")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
    const message = "The service is temporarily unavailable. Please try again.";
    expect(screen.queryByText(message)).toBeNull();
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 503,
        data: expect.objectContaining({ code: "NOT_READY", title: message, detail: message }),
      }),
      { endpointName: "getHome" },
    );
    fireEvent.click(retry);
    expect(await screen.findByRole("heading", { name: "Wallet balance" })).toBeVisible();
    expect(await screen.findByRole("heading", { name: "Recent transactions" })).toBeVisible();
  } finally {
    unsubscribe();
  }
});

it("retries a failed summary from a chart panel while home stays usable", async () => {
  await open(Component, {
    handlers: [
      http.get(
        `${apiUrl}/portal/dashboard/v1/dashboard/summary`,
        () => HttpResponse.json({}, { status: 500 }),
        {
          once: true,
        },
      ),
    ],
  });
  const volume = within(screen.getByRole("region", { name: "Volume, last 7 days" }));
  expect(await volume.findByText("Volume, last 7 days unavailable")).toBeVisible();
  expect(await screen.findByRole("button", { name: /^Settlement/ })).toBeEnabled();
  expect(await screen.findByText("₹ ••••")).toBeVisible();
  fireEvent.click(volume.getByRole("button", { name: "Retry" }));
  expect(await volume.findByRole("img", { name: /Volume, last 7 days/ })).toBeVisible();
});

it("shows the wallet failure and retry while home data remains visible", async () => {
  await open(Component, { home: "wallet-error" });
  expect(await screen.findByText("Balance unavailable", {}, { timeout: 3000 })).toBeVisible();
  expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(await screen.findByRole("heading", { name: "Recent transactions" })).toBeVisible();
  expect(screen.queryByText("₹0.00")).toBeNull();
});

it("renders profile details and reveals the mobile only on request", async () => {
  await open(Profile);
  expect(await screen.findByRole("heading", { name: "Fictional Agent" })).toBeVisible();
  expect(screen.getAllByText("Active").length).toBeGreaterThanOrEqual(1);
  for (const text of [
    "Enabled services",
    "Recharge",
    "Bill payments",
    "AePS",
    "PIN",
    "TPIN",
    "TPIN last changed",
    "Money cooldown",
  ]) {
    expect(screen.getByText(text)).toBeVisible();
  }
  expect(screen.queryByText("bbps")).toBeNull();
  expect(screen.getByRole("link", { name: "Change PIN" })).toHaveAttribute("href", "/profile/pin");
  expect(screen.getByRole("link", { name: "Change TPIN" })).toHaveAttribute(
    "href",
    "/profile/tpin",
  );
  expect(screen.getByRole("link", { name: "Change password" })).toHaveAttribute(
    "href",
    "/profile/password",
  );
  expect(screen.getByText("••••••0001")).toBeVisible();
  expect(screen.queryByText("9000000001")).toBeNull();
  const showMobile = screen.getByRole("button", { name: "Show mobile number" });
  expect(showMobile).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(showMobile);
  expect(screen.getByText("9000000001")).toBeVisible();
  const hideMobile = screen.getByRole("button", { name: "Hide mobile number" });
  expect(hideMobile).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(hideMobile);
  expect(screen.queryByText("9000000001")).toBeNull();
});

it("shows the IST cooldown and keeps service tiles visible and disabled", async () => {
  await open(Component, { home: "cooldown", auth: "settlement-not-enabled" });
  expect(await screen.findByRole("alert")).toHaveTextContent(
    /Money transactions paused until .* IST/,
  );
  const recharge = await screen.findByRole("button", { name: /^Recharge/ });
  expect(recharge).toBeDisabled();
  expect(recharge).toHaveAccessibleDescription(
    "Temporarily unavailable. Wait until the pause ends.",
  );
  expect(screen.queryByRole("button", { name: /^Settlement/ })).toBeNull();
  expect(await screen.findByRole("link", { name: "Today's statement" })).toBeEnabled();
  expect(screen.queryByText("Ready to use for service transactions")).toBeNull();
});

it("shows an incident status note on tiles when degraded or down and omits it when operational or null", async () => {
  await open(Component, {
    handlers: [
      http.get(`${apiUrl}/portal/dashboard/v1/home`, () =>
        HttpResponse.json({
          tiles: [
            {
              code: "recharge",
              titleKey: "services.recharge",
              icon: "smartphone",
              route: "/recharge",
              remote: "recharge",
              available: true,
              incident: { status: "degraded", message: "Slow bank response" },
            },
            {
              code: "bbps",
              titleKey: "services.bbps",
              icon: "receipt",
              route: "/bbps",
              remote: "bbps",
              available: true,
              incident: { status: "operational", message: "All systems go" },
            },
            {
              code: "bc",
              titleKey: "services.bc",
              icon: "bank",
              route: "/dmt",
              remote: "dmt",
              available: true,
              incident: null,
            },
          ],
          banners: [],
          notices: [],
          recentTransactions: [],
        } satisfies GetHomeApiResponse),
      ),
    ],
  });
  const recharge = await screen.findByRole("button", { name: /^Recharge/ });
  expect(recharge).toHaveAccessibleDescription("Slow bank response");
  expect(screen.getByText("Slow bank response")).toBeVisible();
  expect(screen.queryByText("All systems go")).toBeNull();
});

it("pins favourites in pinned order, orders most-used below, updates shortcuts, and filters unentitled tiles", async () => {
  localStorage.setItem(
    "rd-service-favourites:00000000-0000-4000-8000-000000000001",
    JSON.stringify(["not-in-tiles", "pg"]),
  );
  localStorage.setItem("rd-service-favourites:other-agent", JSON.stringify(["cms"]));
  const { router } = await open(Component, {
    handlers: [
      http.get(`${apiUrl}/portal/dashboard/v1/home`, () =>
        HttpResponse.json<GetHomeApiResponse>({
          tiles: [
            {
              code: "recharge",
              titleKey: "services.recharge",
              icon: "smartphone",
              route: "/recharge",
              remote: "recharge",
              available: true,
              incident: null,
            },
            {
              code: "bbps",
              titleKey: "services.bbps",
              icon: "receipt",
              route: "/bbps",
              remote: "bbps",
              available: true,
              incident: null,
            },
            {
              code: "bc",
              titleKey: "services.bc",
              icon: "bank",
              route: "/dmt",
              remote: "dmt",
              available: true,
              incident: null,
            },
            {
              code: "pg",
              titleKey: "services.pg",
              icon: "card",
              route: "/pg",
              remote: "pg",
              available: true,
              incident: null,
            },
          ],
          banners: [],
          notices: [],
          recentTransactions: [],
        }),
      ),
      http.get(`${apiUrl}/portal/dashboard/v1/dashboard/summary`, () =>
        HttpResponse.json({
          asOf: "2026-11-28T06:00:00Z",
          today: {
            volume: 0,
            count: 0,
            success: 0,
            pending: 0,
            failed: 0,
            reversed: 0,
            successRate: null,
          },
          yesterday: { volume: 0, count: 0 },
          last7Days: Array.from({ length: 7 }, (_, index) => ({
            date: `2026-11-2${index + 1}`,
            volume: 0,
            count: 0,
            success: 0,
            failed: 0,
          })),
          serviceMix: [
            { service: "settlement", volume: 1000, count: 99 },
            { service: "bc", volume: 500, count: 12 },
            { service: "recharge", volume: 200, count: 4 },
          ],
          todayReview: [],
        }),
      ),
    ],
  });

  const launcher = within(screen.getByRole("region", { name: "Start a transaction" }));
  const favGroup = await launcher.findByRole("group", { name: "Favourites" });
  expect(
    within(favGroup)
      .getAllByRole("button")
      .filter((button) => !button.getAttribute("aria-label")?.includes("favourites"))
      .map((button) => button.querySelector("span:nth-child(2)")?.firstChild?.textContent),
  ).toEqual(["Card payments"]);
  expect(launcher.queryByRole("button", { name: /^Settlement/ })).toBeNull();
  expect(launcher.queryByRole("button", { name: /^Cash collection/ })).toBeNull();

  const mostUsedGroup = launcher.getByRole("group", { name: "Most used" });
  expect(
    within(mostUsedGroup)
      .getAllByRole("button")
      .filter((button) => !button.getAttribute("aria-label")?.includes("favourites"))
      .map((button) => button.querySelector("span:nth-child(2)")?.firstChild?.textContent),
  ).toEqual(["Money transfer", "Recharge"]);

  const moreGroup = launcher.getByRole("group", { name: "More services" });
  expect(within(moreGroup).getByRole("button", { name: /^Bill payments/ })).toBeVisible();

  const bbpsStar = within(
    within(moreGroup).getByRole("button", { name: /^Bill payments/ }).parentElement!,
  ).getByRole("button", { name: "Add to favourites" });
  expect(bbpsStar).toHaveAttribute("aria-pressed", "false");
  expect(bbpsStar.tabIndex).not.toBe(-1);
  fireEvent.click(bbpsStar);

  expect(
    within(launcher.getByRole("group", { name: "Favourites" }))
      .getAllByRole("button")
      .filter((button) => !button.getAttribute("aria-label")?.includes("favourites"))
      .map((button) => button.querySelector("span:nth-child(2)")?.firstChild?.textContent),
  ).toEqual(["Card payments", "Bill payments"]);
  expect(JSON.parse(localStorage.getItem("rd-service-favourites:other-agent")!)).toEqual(["cms"]);

  expect(launcher.getByRole("button", { name: /^Card payments/ })).toHaveAttribute(
    "aria-keyshortcuts",
    "1",
  );
  fireEvent.keyDown(document.body, { key: "1" });
  await waitFor(() => expect(router.state.location.pathname).toBe("/pg"));
});

it("keeps catalogue order without Favourites or Most used headers when empty", async () => {
  await open(Component, { home: "empty" });
  const launcher = within(await screen.findByRole("region", { name: "Start a transaction" }));
  await launcher.findByRole("button", { name: /^Recharge/ });
  expect(launcher.queryByRole("group", { name: "Favourites" })).toBeNull();
  expect(launcher.queryByRole("group", { name: "Most used" })).toBeNull();
});

const launcherTiles: GetHomeApiResponse["tiles"] = [
  {
    code: "recharge",
    titleKey: "services.recharge",
    icon: "smartphone",
    route: "/recharge",
    remote: "recharge",
    available: true,
    incident: null,
  },
  {
    code: "bbps",
    titleKey: "services.bbps",
    icon: "receipt",
    route: "/bbps",
    remote: "bbps",
    available: true,
    incident: null,
  },
  {
    code: "bc",
    titleKey: "services.bc",
    icon: "bank",
    route: "/dmt",
    remote: "dmt",
    available: true,
    incident: null,
  },
  {
    code: "pg",
    titleKey: "services.pg",
    icon: "card",
    route: "/pg",
    remote: "pg",
    available: true,
    incident: null,
  },
];

const summaryBody = (serviceMix: Array<{ service: string; volume: number; count: number }>) => ({
  asOf: "2026-11-28T06:00:00Z",
  today: {
    volume: 0,
    count: 0,
    success: 0,
    pending: 0,
    failed: 0,
    reversed: 0,
    successRate: null,
  },
  yesterday: { volume: 0, count: 0 },
  last7Days: Array.from({ length: 7 }, (_, index) => ({
    date: `2026-11-2${index + 1}`,
    volume: 0,
    count: 0,
    success: 0,
    failed: 0,
  })),
  serviceMix,
  todayReview: [],
});

const serviceLabels = (container: HTMLElement) =>
  within(container)
    .getAllByRole("button")
    .filter((button) => !button.getAttribute("aria-label")?.includes("favourites"))
    .map((button) => button.querySelector("span:nth-child(2)")?.firstChild?.textContent);

it("orders by favourites while summary loads, applies most-used once on settle, and ignores background refetches", async () => {
  localStorage.setItem(
    "rd-service-favourites:00000000-0000-4000-8000-000000000001",
    JSON.stringify(["pg"]),
  );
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
    return <Component />;
  }

  const { router } = await open(DashboardProbe, {
    handlers: [
      http.get(`${apiUrl}/portal/dashboard/v1/home`, () =>
        HttpResponse.json<GetHomeApiResponse>({
          tiles: launcherTiles,
          banners: [],
          notices: [],
          recentTransactions: [],
        }),
      ),
      http.get(`${apiUrl}/portal/dashboard/v1/dashboard/summary`, async () => {
        summaryCalls += 1;
        if (summaryCalls === 1) {
          await firstPending;
          return HttpResponse.json(
            summaryBody([
              { service: "bc", volume: 500, count: 20 },
              { service: "recharge", volume: 200, count: 5 },
            ]),
          );
        }
        return HttpResponse.json(
          summaryBody([
            { service: "bbps", volume: 900, count: 99 },
            { service: "recharge", volume: 200, count: 5 },
          ]),
        );
      }),
    ],
  });

  const launcher = await screen.findByRole("region", { name: "Start a transaction" });
  const favGroup = await within(launcher).findByRole("group", { name: "Favourites" });
  expect(serviceLabels(favGroup)).toEqual(["Card payments"]);
  expect(within(launcher).queryByRole("group", { name: "Most used" })).toBeNull();
  expect(serviceLabels(within(launcher).getByRole("group", { name: "More services" }))).toEqual([
    "Recharge",
    "Bill payments",
    "Money transfer",
  ]);
  expect(within(launcher).getByRole("button", { name: /^Card payments/ })).toHaveAttribute(
    "aria-keyshortcuts",
    "1",
  );
  expect(within(launcher).getByRole("button", { name: /^Recharge/ })).toHaveAttribute(
    "aria-keyshortcuts",
    "2",
  );

  resolveFirst();
  const mostUsed = await within(launcher).findByRole("group", { name: "Most used" });
  expect(serviceLabels(mostUsed)).toEqual(["Money transfer", "Recharge"]);
  expect(within(launcher).getByRole("button", { name: /^Money transfer/ })).toHaveAttribute(
    "aria-keyshortcuts",
    "2",
  );

  act(() => dispatchRefetch());
  await waitFor(() => expect(summaryCalls).toBe(2));
  expect(serviceLabels(within(launcher).getByRole("group", { name: "Most used" }))).toEqual([
    "Money transfer",
    "Recharge",
  ]);
  expect(serviceLabels(within(launcher).getByRole("group", { name: "More services" }))).toEqual([
    "Bill payments",
  ]);

  fireEvent.keyDown(document.body, { key: "2" });
  await waitFor(() => expect(router.state.location.pathname).toBe("/dmt"));
});

it("falls back to favourites then catalogue order when summary errors", async () => {
  localStorage.setItem(
    "rd-service-favourites:00000000-0000-4000-8000-000000000001",
    JSON.stringify(["pg"]),
  );
  await open(Component, {
    handlers: [
      http.get(`${apiUrl}/portal/dashboard/v1/home`, () =>
        HttpResponse.json<GetHomeApiResponse>({
          tiles: launcherTiles,
          banners: [],
          notices: [],
          recentTransactions: [],
        }),
      ),
      http.get(`${apiUrl}/portal/dashboard/v1/dashboard/summary`, () =>
        HttpResponse.json({}, { status: 500 }),
      ),
    ],
  });

  const launcher = await screen.findByRole("region", { name: "Start a transaction" });
  const favGroup = await within(launcher).findByRole("group", { name: "Favourites" });
  expect(serviceLabels(favGroup)).toEqual(["Card payments"]);
  expect(within(launcher).queryByRole("group", { name: "Most used" })).toBeNull();
  expect(serviceLabels(within(launcher).getByRole("group", { name: "More services" }))).toEqual([
    "Recharge",
    "Bill payments",
    "Money transfer",
  ]);
  expect(within(launcher).getByRole("button", { name: /^Recharge/ })).toHaveAttribute(
    "aria-keyshortcuts",
    "2",
  );
});
