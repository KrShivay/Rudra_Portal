import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { http, HttpResponse, type RequestHandler } from "msw";
import { setupServer } from "msw/node";
import { createHandlers } from "@rd/api-client/mocks";
import { ApiStoreProvider, ConfigProvider, SessionProvider } from "@rd/platform";
import { ThemeProvider, ToastProvider } from "@rd/ui";
import { routes } from "../src/routes";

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

const apiUrl = "http://localhost:3001";
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  server.events.removeAllListeners();
});
afterAll(() => server.close());

async function open(path = "/insurance", overrides: RequestHandler[] = []) {
  server.use(...overrides, ...createHandlers(apiUrl));
  const login = await fetch(`${apiUrl}/portal/auth/v1/login`, { method: "POST" });
  expect(login.ok).toBe(true);
  const router = createMemoryRouter(
    [
      ...routes.routes,
      { path: "/reports", element: <p data-testid="shared-reports">Shared reports</p> },
    ],
    {
      initialEntries: [path],
      future: { v7_relativeSplatPath: true },
    },
  );
  render(
    <ThemeProvider>
      <ToastProvider>
        <ConfigProvider config={{ apiUrl, remotes: {}, flags: {} }}>
          <ApiStoreProvider>
            <SessionProvider>
              <RouterProvider router={router} future={{ v7_startTransition: true }} />
            </SessionProvider>
          </ApiStoreProvider>
        </ConfigProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
  return router;
}

const button = (name: string) => screen.getByRole("button", { name });
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

it("searches the renewal report by product", async () => {
  await open("/insurance?tab=renewals");
  expect(await screen.findByText("Shop insurance")).toBeVisible();
  expect(screen.queryByText("Available balance")).toBeNull();
  expect(screen.queryByRole("region", { name: "Wallet balance" })).toBeNull();
  expect(screen.getByText("Two-wheeler")).toBeVisible();
  fill("Search renewals", "shop");
  fireEvent.click(button("Search"));
  await waitFor(() => expect(screen.queryByText("Two-wheeler")).toBeNull());
  expect(await screen.findByText("Shop insurance")).toBeVisible();
  expect(screen.getByText("Ravi Sharma")).toBeVisible();
});

async function fillLookup(policy: string) {
  await screen.findByLabelText("Policy number");
  fill("Policy number", policy);
  fill("Policyholder email", "customer@example.test");
  fill("Policyholder date of birth", "1980-01-01");
  fireEvent.click(button("Next"));
}

it("fetches a premium, shows the fee, checks TPIN and opens the receipt in Today", async () => {
  await open();
  await fillLookup("123456780");
  expect(await screen.findByText("Simulated LIC customer")).toBeVisible();
  expect(await screen.findByText("Available to spend")).toBeVisible();
  expect(screen.queryByText("Available balance")).toBeNull();
  fireEvent.click(button("Next"));
  expect(await screen.findByRole("region", { name: "Payment breakdown" })).toHaveTextContent(
    "Total wallet debit",
  );
  // The debit is visible, so the projected balance must stay hidden until asked for.
  expect(screen.getByText(/After this payment/)).not.toHaveTextContent(/\d/);
  fill("TPIN", "111111");
  fireEvent.click(button("Pay premium"));
  expect(await screen.findByText("The TPIN you entered is incorrect.")).toBeVisible();
  expect(screen.getByLabelText("TPIN")).toHaveValue("");
  fill("TPIN", "135790");
  fireEvent.click(button("Pay premium"));
  expect(await screen.findByRole("dialog", { name: "LIC premium payment" })).toBeVisible();
  fireEvent.click(button("Done"));
  fireEvent.click(screen.getByRole("tab", { name: "Today" }));
  fireEvent.click(await screen.findByRole("button", { name: "Invoice" }));
  expect(await screen.findByRole("dialog", { name: "Payment receipt" })).toBeVisible();
  expect(screen.getByText("Payment receipt")).toBeVisible();
  expect(screen.getAllByText("123456780").length).toBeGreaterThan(0);
});

it("displays an already-paid response and keeps the agent on lookup", async () => {
  await open();
  await fillLookup("123456704");
  expect(await screen.findByText("This LIC premium has already been paid")).toBeVisible();
  expect(screen.getByLabelText("Policy number")).toHaveValue("123456704");
  expect(screen.queryByLabelText("TPIN")).toBeNull();
});

it("links to All reports from Today and redirects legacy ?tab=reports URLs", async () => {
  await open("/insurance?tab=today");
  await screen.findByRole("heading", { name: "Today’s LIC payments" });
  expect(screen.queryByRole("tab", { name: "Reports" })).toBeNull();
  expect(screen.queryByLabelText("From date (IST)")).toBeNull();
  expect(screen.getByRole("link", { name: "All reports" })).toHaveAttribute(
    "href",
    "/reports?service=insurance",
  );

  const router = await open("/insurance?tab=reports");
  expect(await screen.findByTestId("shared-reports")).toBeVisible();
  expect(router.state.location.pathname + router.state.location.search).toBe(
    "/reports?service=insurance",
  );
});

it("shows unknown-status guidance on an unresolved LIC submission, reuses the key, and keeps 4xx rejections", async () => {
  const keys: Array<string | null> = [];
  let attempt = 0;
  const createdAt = new Date().toISOString();
  await open("/insurance", [
    http.post(`${apiUrl}/portal/insurance/v1/lic/payments`, ({ request }) => {
      keys.push(request.headers.get("Idempotency-Key"));
      attempt++;
      if (attempt === 1) return HttpResponse.error();
      if (attempt === 2) {
        return HttpResponse.json(
          { code: "LIC_ALREADY_PAID", detail: "This LIC premium has already been paid." },
          { status: 409 },
        );
      }
      return HttpResponse.json(
        {
          id: crypto.randomUUID(),
          policyNumber: "123456780",
          amount: 125_000,
          fee: 500,
          total: 125_500,
          status: "success",
          reason: null,
          providerRef: "LIC-999",
          createdAt,
          completedAt: createdAt,
        },
        { status: 201 },
      );
    }),
  ]);
  await fillLookup("123456780");
  await screen.findByText("Simulated LIC customer");
  fireEvent.click(button("Next"));
  await screen.findByText("Total wallet debit");

  fill("TPIN", "135790");
  fireEvent.click(button("Pay premium"));
  expect(
    await screen.findByText(/status is unknown.*Do not pay again.*Today or Reports/i),
  ).toBeVisible();

  fill("TPIN", "135790");
  fireEvent.click(button("Pay premium"));
  expect(await screen.findByText("This LIC premium has already been paid.")).toBeVisible();
  expect(screen.queryByText(/status is unknown/i)).toBeNull();

  fill("TPIN", "135790");
  fireEvent.click(button("Pay premium"));
  expect(await screen.findByRole("dialog", { name: "LIC premium payment" })).toBeVisible();
  expect(keys).toEqual([expect.stringMatching(/^[\da-f-]{36}$/), keys[0], keys[0]]);
});

it("surfaces a polling failure alert on a pending LIC payment and recovers via Check status", async () => {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const pending = {
    id,
    policyNumber: "123456702",
    amount: 125_000,
    fee: 500,
    total: 125_500,
    status: "pending" as const,
    reason: null,
    providerRef: null,
    createdAt,
    completedAt: null,
  };
  let calls = 0;
  await open("/insurance", [
    http.post(`${apiUrl}/portal/insurance/v1/lic/payments`, () =>
      HttpResponse.json(pending, { status: 201 }),
    ),
    http.get(`${apiUrl}/portal/insurance/v1/lic/payments/${id}`, () => {
      calls++;
      if (calls === 1) return HttpResponse.error();
      if (calls === 2) return HttpResponse.json(pending);
      return HttpResponse.json({
        ...pending,
        status: "success",
        providerRef: "LIC-702",
        completedAt: createdAt,
      });
    }),
  ]);
  await fillLookup("123456702");
  await screen.findByText("Simulated LIC customer");
  fireEvent.click(button("Next"));
  await screen.findByText("Total wallet debit");
  fill("TPIN", "135790");
  fireEvent.click(button("Pay premium"));

  const dialog = await screen.findByRole("dialog", { name: "LIC premium payment" });
  expect(
    await within(dialog).findByText("Couldn't get the latest status. Check again before retrying."),
  ).toBeVisible();
  fireEvent.click(within(dialog).getByRole("button", { name: "Check status" }));
  await waitFor(() =>
    expect(
      within(dialog).queryByText("Couldn't get the latest status. Check again before retrying."),
    ).toBeNull(),
  );
  fireEvent.click(within(dialog).getByRole("button", { name: "Check status" }));
  await waitFor(() =>
    expect(within(dialog).getByRole("button", { name: "Invoice" })).toBeVisible(),
  );
});

it("avoids duplicate report links on LIC premium and masks TPIN with a toggle", async () => {
  await open("/insurance");
  await screen.findByLabelText("Policy number");
  expect(screen.queryByRole("link", { name: "All reports" })).toBeNull();
  expect(screen.getByRole("link", { name: "View all" })).toHaveAttribute(
    "href",
    "/insurance?tab=today",
  );
  await fillLookup("123456780");
  await screen.findByText("Simulated LIC customer");
  fireEvent.click(button("Next"));
  const tpinInput = await screen.findByLabelText("TPIN");
  expect(tpinInput).toHaveAttribute("type", "password");
  fireEvent.click(screen.getByRole("button", { name: "Show TPIN" }));
  expect(tpinInput).toHaveAttribute("type", "text");
});

it("renders stacked cards instead of a table for LIC Today under 600px", async () => {
  const originalMatchMedia = window.matchMedia;
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes("max-width"),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  try {
    const createdAt = "2026-04-02T10:00:00.000Z";
    await open("/insurance?tab=today", [
      http.get(`${apiUrl}/portal/insurance/v1/lic/payments`, () =>
        HttpResponse.json({
          items: [
            {
              id: "01950000-0000-7000-8000-000000000099",
              policyNumber: "123456780",
              amount: 125_000,
              fee: 500,
              total: 125_500,
              status: "success",
              reason: null,
              providerRef: "LIC-99",
              createdAt,
              completedAt: createdAt,
            },
          ],
          nextCursor: null,
        }),
      ),
    ]);
    expect(await screen.findByRole("button", { name: "Invoice" })).toBeVisible();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("₹1,255.00")).toBeVisible();
    expect(screen.getByText("Policy 123456780")).toBeVisible();
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

it("shows all required field errors on empty submit, focuses the first field, and maps server fieldErrors", async () => {
  await open("/insurance", [
    http.post(`${apiUrl}/portal/insurance/v1/lic/fetch`, () =>
      HttpResponse.json(
        {
          code: "VALIDATION_ERROR",
          detail: "Check the form fields.",
          fieldErrors: { email: "Use the registered policyholder email" },
        },
        { status: 422 },
      ),
    ),
  ]);
  await screen.findByLabelText("Policy number");
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Enter policy number")).toBeVisible();
  expect(screen.getByText("Enter policyholder email")).toBeVisible();
  expect(screen.getByText("Enter the date of birth on the policy.")).toBeVisible();
  expect(document.activeElement).toBe(screen.getByLabelText("Policy number"));

  fill("Policy number", "123456780");
  fill("Policyholder email", "holder@example.com");
  fill("Policyholder date of birth", "1990-01-15");
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Use the registered policyholder email")).toBeVisible();
  expect(document.activeElement).toBe(screen.getByLabelText("Policyholder email"));
});

it("opens a countdown dialog with vehicle copy and https partner redirect on Renew", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
  await open("/insurance?tab=renewals", [
    http.get(`${apiUrl}/portal/insurance/v1/renewals/partners`, () =>
      HttpResponse.json({
        items: [
          { code: "zopper", name: "Zopper", countdownSeconds: 1 },
          { code: "insurancedekho", name: "InsuranceDekho", countdownSeconds: 1 },
          { code: "gibl", name: "GIBL", countdownSeconds: 1 },
        ],
      }),
    ),
  ]);
  const renewBtn = await screen.findByRole("button", { name: "Renew 910000001" });
  expect(screen.queryByRole("button", { name: "Renew 910000003" })).toBeNull();
  fireEvent.click(renewBtn);
  const dialog = await screen.findByRole("dialog", { name: "Renew with Zopper" });
  expect(within(dialog).getByText("DL01AB1234")).toBeVisible();
  fireEvent.click(within(dialog).getByRole("button", { name: "Copy vehicle no." }));
  expect(writeText).toHaveBeenCalledWith("DL01AB1234");
  await waitFor(
    () =>
      expect(openSpy).toHaveBeenCalledWith(
        expect.stringMatching(/^https:\/\/sandbox\.zopper\.example\.com\/renew/),
        "_blank",
        "noopener,noreferrer",
      ),
    { timeout: 3000 },
  );
});

it("renders full-width LIC policy entry inputs", async () => {
  await open();
  expect(
    (await screen.findByTestId("insurance-lic-policy-number")).closest(".MuiInputBase-root"),
  ).toHaveClass("MuiInputBase-fullWidth");
  expect(screen.getByTestId("insurance-lic-email").closest(".MuiInputBase-root")).toHaveClass(
    "MuiInputBase-fullWidth",
  );
});

it("UX-4.43 stops countdown on manual Open partner and shows loading before redirect URL arrives", async () => {
  let resolveRedirect!: (res: Response) => void;
  // Browsers return null for noopener tabs, opened or not.
  const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
  await open("/insurance?tab=renewals", [
    http.get(`${apiUrl}/portal/insurance/v1/renewals/partners`, () =>
      HttpResponse.json({
        items: [{ code: "zopper", name: "Zopper", countdownSeconds: 1 }],
      }),
    ),
    http.post(`${apiUrl}/portal/insurance/v1/renewals/:id/redirect`, async () => {
      return await new Promise<Response>((resolve) => {
        resolveRedirect = resolve;
      });
    }),
  ]);

  fireEvent.click(await screen.findByRole("button", { name: "Renew 910000001" }));
  const dialog = await screen.findByRole("dialog", { name: "Renew with Zopper" });
  expect(within(dialog).getByTestId("insurance-renew-loading")).toBeVisible();
  expect(within(dialog).queryByTestId("insurance-renew-ready")).toBeNull();

  // Resolve slow redirect URL
  resolveRedirect(
    HttpResponse.json({ redirectUrl: "https://sandbox.zopper.example.com/renew/910000001" }),
  );
  const openBtn = await within(dialog).findByTestId("insurance-renew-partner");
  fireEvent.click(openBtn);
  expect(openSpy).toHaveBeenCalledTimes(1);
  expect(within(dialog).getByTestId("insurance-renew-ready")).toHaveTextContent(
    /opens in a new tab/,
  );

  // Countdown must stay stopped — no second auto-open
  await new Promise((r) => setTimeout(r, 1200));
  expect(openSpy).toHaveBeenCalledTimes(1);
});

it("UX-4.44 does not report false success when clipboard is unavailable or rejected", async () => {
  const writeText = vi.fn().mockRejectedValue(new Error("denied"));
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
  await open("/insurance?tab=renewals");
  fireEvent.click(await screen.findByRole("button", { name: "Renew 910000001" }));
  const dialog = await screen.findByRole("dialog", { name: "Renew with Zopper" });

  fireEvent.click(within(dialog).getByTestId("insurance-renew-copy-vehicle"));
  expect(await within(dialog).findByTestId("insurance-renew-copy-error")).toBeVisible();
  Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
  fireEvent.click(within(dialog).getByTestId("insurance-renew-copy-vehicle"));
  expect(await within(dialog).findByTestId("insurance-renew-copy-error")).toBeVisible();
  expect(screen.queryByText("Vehicle number copied.")).toBeNull();
});
