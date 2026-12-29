import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { http, HttpResponse, type RequestHandler } from "msw";
import { setupServer } from "msw/node";
import { createHandlers } from "@rd/api-client/mocks";
import { ApiStoreProvider, ConfigProvider, SessionProvider } from "@rd/platform";
import { setLanguage, ThemeProvider, ToastProvider } from "@rd/ui";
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
  act(() => setLanguage("en"));
  server.resetHandlers();
  server.events.removeAllListeners();
});
afterAll(() => server.close());

async function open(path = "/cms", overrides: RequestHandler[] = []) {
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
  fireEvent.change(screen.getByLabelText(label, { exact: false, selector: "input, textarea" }), {
    target: { value },
  });

async function selectBiller(name: string) {
  const picker = await screen.findByRole("combobox", { name: "Biller" });
  expect(screen.queryByText("Available balance")).toBeNull();
  expect(screen.queryByRole("region", { name: "Wallet balance" })).toBeNull();
  fireEvent.mouseDown(picker);
  fireEvent.click(await screen.findByRole("option", { name }));
}

it("renders loan and mobile fields from Core, then collects a fixed due and opens its invoice", async () => {
  await open();
  await selectBiller("Example Finance");
  fill("Loan reference", "LOAN1000");
  fill("Registered mobile", "1111111111");
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Enter 10 digits, starting with 6–9.")).toBeVisible();
  fill("Registered mobile", "9000000000");
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Amount due")).toBeVisible();
  expect(await screen.findByText("Available to spend")).toBeVisible();
  expect(screen.queryByText("Available balance")).toBeNull();
  fireEvent.click(button("Next"));
  expect(await screen.findByRole("region", { name: "Payment breakdown" })).toHaveTextContent(
    "Total wallet debit",
  );
  // The debit is visible, so the projected balance must stay hidden until asked for.
  expect(screen.getByText(/After this payment/)).not.toHaveTextContent(/\d/);
  fill("TPIN", "111111");
  fireEvent.click(button("Confirm collection"));
  expect(await screen.findByText("The TPIN you entered is incorrect.")).toBeVisible();
  expect(screen.getByLabelText("TPIN")).toHaveValue("");
  fill("TPIN", "135790");
  fireEvent.click(button("Confirm collection"));
  expect(await screen.findByRole("dialog", { name: "Cash collection payment" })).toBeVisible();
  fireEvent.click(button("Done"));
  fireEvent.click(screen.getByRole("tab", { name: "Today" }));
  fireEvent.click(await screen.findByRole("button", { name: "Invoice" }));
  expect(await screen.findByRole("dialog", { name: "Payment receipt" })).toBeVisible();
  expect(screen.getAllByText("LOAN1000").length).toBeGreaterThan(0);
});

it("locks the submitted collection and retries the same details and key with a fresh TPIN", async () => {
  const attempts: { key: string | null; body: unknown }[] = [];
  await open("/cms", [
    http.post(`${apiUrl}/portal/cms/v1/payments`, async ({ request }) => {
      attempts.push({
        key: request.headers.get("Idempotency-Key"),
        body: await request.clone().json(),
      });
      if (attempts.length === 1) return HttpResponse.error();
    }),
  ]);
  await selectBiller("Example Finance");
  fill("Loan reference", "LOAN1000");
  fill("Registered mobile", "9000000000");
  fireEvent.click(button("Next"));
  await screen.findByText("Amount due");
  fireEvent.click(button("Next"));
  await screen.findByText("Total wallet debit");
  fill("TPIN", "111111");
  fireEvent.click(button("Confirm collection"));

  expect(await screen.findByText(/Details are locked/)).toBeVisible();
  expect(button("Change Biller")).toBeDisabled();
  fireEvent.click(button("Change Biller"));
  expect(screen.getByRole("heading", { name: "Review and confirm" })).toBeVisible();
  fireEvent.click(screen.getByRole("link", { name: "Check Today" }));
  fireEvent.click(screen.getByRole("tab", { name: "Collect" }));
  expect(button("Change Biller")).toBeDisabled();
  expect(screen.getByLabelText("TPIN")).toHaveValue("");
  fireEvent.click(button("Retry same collection"));
  expect(attempts).toHaveLength(1);
  fill("TPIN", "135790");
  fireEvent.click(button("Retry same collection"));
  expect(await screen.findByRole("dialog", { name: "Cash collection payment" })).toBeVisible();
  expect(attempts).toHaveLength(2);
  expect(attempts[0]!.key).toBeTruthy();
  expect(attempts[1]).toEqual({
    ...attempts[0],
    body: { ...(attempts[0]!.body as object), tpin: "135790" },
  });
});

it("validates the amount for an open collection and formats the fee", async () => {
  await open();
  await selectBiller("Example Company");
  expect(screen.queryByLabelText("Loan reference", { exact: false })).toBeNull();
  fill("Customer mobile", "9000000080");
  fireEvent.click(button("Next"));
  expect(await screen.findByLabelText("Cash collected (₹)")).toHaveValue("");
  fill("Cash collected (₹)", "1001");
  fireEvent.click(button("Next"));
  expect(await screen.findByText(/^Enter an amount from/)).toBeVisible();
  fill("Cash collected (₹)", "150.50");
  expect(screen.getByText("One hundred fifty rupees and fifty paise")).toBeVisible();
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Service fee")).toBeVisible();
  expect(screen.getByText("₹152.50")).toBeVisible();
});

it("links to All reports from Today and redirects legacy ?tab=reports URLs", async () => {
  await open("/cms?tab=today");
  await screen.findByRole("heading", { name: "Today’s collections" });
  expect(screen.queryByRole("tab", { name: "Reports" })).toBeNull();
  expect(screen.queryByLabelText("From date (IST)")).toBeNull();
  expect(screen.getByRole("link", { name: "All reports" })).toHaveAttribute(
    "href",
    "/reports?service=cms",
  );

  const router = await open("/cms?tab=reports");
  expect(await screen.findByTestId("shared-reports")).toBeVisible();
  expect(router.state.location.pathname + router.state.location.search).toBe(
    "/reports?service=cms",
  );
});

it("surfaces a polling failure alert on a pending CMS payment and recovers via Check status", async () => {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const pending = {
    id,
    billerId: "loan",
    billerName: "Example Finance",
    reference: "LOAN1002",
    amount: 45_000,
    fee: 200,
    total: 45_200,
    status: "pending" as const,
    reason: null,
    providerRef: null,
    createdAt,
    completedAt: null,
  };
  let calls = 0;
  await open("/cms", [
    http.post(`${apiUrl}/portal/cms/v1/payments`, () =>
      HttpResponse.json(pending, { status: 201 }),
    ),
    http.get(`${apiUrl}/portal/cms/v1/payments/${id}`, () => {
      calls++;
      if (calls === 1) return HttpResponse.error();
      if (calls === 2) return HttpResponse.json(pending);
      return HttpResponse.json({
        ...pending,
        status: "success",
        providerRef: "CMS-1002",
        completedAt: createdAt,
      });
    }),
  ]);
  await selectBiller("Example Finance");
  fill("Loan reference", "LOAN1002");
  fill("Registered mobile", "9000000000");
  fireEvent.click(button("Next"));
  await screen.findByText("Amount due");
  fireEvent.click(button("Next"));
  await screen.findByText("Total wallet debit");
  fill("TPIN", "135790");
  fireEvent.click(button("Confirm collection"));

  const dialog = await screen.findByRole("dialog", { name: "Cash collection payment" });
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

it("avoids duplicate report links on CMS Collect and masks TPIN with a toggle", async () => {
  await open("/cms");
  await selectBiller("Example Finance");
  expect(screen.queryByRole("link", { name: "All reports" })).toBeNull();
  expect(screen.getByRole("link", { name: "View all" })).toHaveAttribute("href", "/cms?tab=today");
  fill("Loan reference", "LOAN1000");
  fill("Registered mobile", "9000000000");
  fireEvent.click(button("Next"));
  await screen.findByText("Amount due");
  fireEvent.click(button("Next"));
  const tpinInput = await screen.findByLabelText("TPIN");
  expect(tpinInput).toHaveAttribute("type", "password");
  fireEvent.click(screen.getByRole("button", { name: "Show TPIN" }));
  expect(tpinInput).toHaveAttribute("type", "text");
});

it("renders stacked cards instead of a table for CMS Today under 600px", async () => {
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
    await open("/cms?tab=today", [
      http.get(`${apiUrl}/portal/cms/v1/payments`, () =>
        HttpResponse.json({
          items: [
            {
              id: "01950000-0000-7000-8000-000000000066",
              billerId: "loan",
              billerName: "Example Finance",
              reference: "LOAN66",
              amount: 45_000,
              fee: 200,
              total: 45_200,
              status: "success",
              reason: null,
              providerRef: "CMS-66",
              createdAt,
              completedAt: createdAt,
            },
          ],
          nextCursor: null,
        }),
      ),
    ]);
    const panel = within(await screen.findByRole("tabpanel", { name: "Today" }));
    expect(await panel.findByRole("button", { name: "Invoice" })).toBeVisible();
    expect(panel.queryByRole("table")).toBeNull();
    const list = within(panel.getByRole("list"));
    expect(list.getByText("₹452.00")).toBeVisible();
    expect(list.getByText("Example Finance · LOAN66")).toBeVisible();
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

it("shows required field error on empty submit, focuses first invalid field, and maps server fieldErrors", async () => {
  await open("/cms", [
    http.post(`${apiUrl}/portal/cms/v1/fetch`, () =>
      HttpResponse.json(
        {
          code: "VALIDATION_ERROR",
          detail: "Check the form fields.",
          fieldErrors: { "fields.loan_ref": "Loan account not found" },
        },
        { status: 422 },
      ),
    ),
  ]);
  const billerInput = await screen.findByRole("combobox", { name: "Biller" });
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Select a biller.")).toBeVisible();
  expect(document.activeElement).toBe(billerInput);

  fireEvent.keyDown(billerInput, { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: "Example Finance" }));
  const loanInput = await screen.findByLabelText(/Loan reference/);
  fireEvent.click(button("Next"));
  expect(screen.getAllByText("This field is required.").length).toBeGreaterThanOrEqual(1);
  expect(document.activeElement).toBe(loanInput);

  fill("Loan reference", "LOAN1234");
  fill("Registered mobile", "9000000000");
  fireEvent.click(await screen.findByRole("button", { name: "Next" }));
  expect(await screen.findByText("Loan account not found")).toBeVisible();
  expect(document.activeElement).toBe(loanInput);
});

const pickupBase = `${apiUrl}/portal/cms/v1`;
const pickupId = "c574747c-e29c-4bec-8e90-44786ed179b4";
const employeeFixture = {
  code: "1234567",
  name: "Example employee",
  branch: "Central",
  hub: "Mumbai",
  state: "Maharashtra",
  maskedMobile: "******4321",
};

function pickupFixture() {
  const now = new Date().toISOString();
  return {
    id: pickupId,
    kind: "cash_pickup",
    billerId: "cash_pickup",
    billerName: "Cash pickup",
    reference: employeeFixture.code,
    amount: 12300,
    fee: 0,
    total: 12300,
    status: "pending",
    reason: null,
    providerRef: null,
    createdAt: now,
    completedAt: null,
    message: "Checking cash pickup status",
    challenge: {
      challengeId: "2e4fefcc-cbdc-4816-885b-f5fef62b340b",
      attemptsLeft: 3,
      resendsLeft: 2,
      resendAt: new Date(Date.now() + 30000).toISOString(),
      expiresAt: new Date(Date.now() + 300000).toISOString(),
    },
  };
}

const editPickup = (field: string, value: string) =>
  fireEvent.change(screen.getByTestId(`cms-pickup-${field}-input`), { target: { value } });
const pickupLookup = http.get(`${pickupBase}/employees/1234567`, () =>
  HttpResponse.json(employeeFixture),
);
const pickupQuote = http.post(`${pickupBase}/depositions/quote`, () =>
  HttpResponse.json({
    employeeCode: employeeFixture.code,
    rupees: 123,
    amount: 12300,
    fee: 0,
    total: 12300,
  }),
);

async function pickupTpin() {
  await screen.findByTestId("cms-pickup-employee-input");
  editPickup("employee", "123456");
  expect(screen.queryByTestId("cms-pickup-employee")).toBeNull();
  editPickup("employee", "1234567");
  expect(await screen.findByTestId("cms-pickup-employee")).toHaveTextContent("******4321");
  editPickup("amount", "00123");
  expect(screen.getByTestId("cms-pickup-amount-input")).toHaveValue("123");
  expect(screen.getByText("One hundred twenty-three rupees")).toBeVisible();
  fireEvent.click(screen.getByTestId("cms-pickup-next"));
  expect(await screen.findByTestId("cms-pickup-tpin")).toBeVisible();
  editPickup("tpin", "135790");
  fireEvent.click(screen.getByTestId("cms-pickup-tpin-confirm"));
}

it("recovers a pending initiation by key, verifies the employee OTP and shows the receipt", async () => {
  const deposition = pickupFixture();
  const submitted = vi.fn();
  const tracked = vi.fn();
  const verified = vi.fn();
  await open("/cms?tab=pickup", [
    pickupLookup,
    pickupQuote,
    http.post(`${pickupBase}/depositions`, async ({ request }) => {
      submitted(request.headers.get("idempotency-key"), await request.json());
      return HttpResponse.json(
        { status: "pending", requestId: "test-reference", message: "Checking cash pickup status" },
        { status: 202 },
      );
    }),
    http.get(`${pickupBase}/depositions/by-key/:key`, ({ params }) => {
      tracked(params.key);
      return HttpResponse.json({ deposition });
    }),
    http.post(`${pickupBase}/depositions/${pickupId}/verify`, async ({ request }) => {
      verified(await request.json());
      return HttpResponse.json({
        ...deposition,
        status: "success",
        providerRef: "CMS-PICKUP-1",
        completedAt: new Date().toISOString(),
        challenge: null,
        message: "Cash pickup completed.",
      });
    }),
  ]);
  await pickupTpin();
  const attempts = await screen.findByTestId("cms-pickup-otp-attempts");
  expect(attempts).toHaveTextContent("Attempts left: 3");
  expect(screen.getByTestId("cms-pickup-otp-resend")).toBeDisabled();
  expect(submitted).toHaveBeenCalledExactlyOnceWith(expect.any(String), {
    employeeCode: employeeFixture.code,
    expectedTotal: 12300,
    rupees: 123,
    tpin: "135790",
  });
  expect(tracked).toHaveBeenCalledWith(submitted.mock.calls[0]![0]);
  editPickup("otp", "123456");
  fireEvent.click(screen.getByTestId("cms-pickup-otp-verify"));
  const receipt = await screen.findByRole("dialog", { name: "Payment receipt" });
  expect(verified).toHaveBeenCalledExactlyOnceWith({
    challengeId: deposition.challenge.challengeId,
    attemptsLeft: 3,
    otp: "123456",
  });
  expect(receipt).toHaveTextContent(employeeFixture.code);
  expect(within(receipt).getByTestId("payment-receipt-complaint")).toHaveAttribute(
    "href",
    `/support?service=cms&reference=${pickupId}`,
  );
});

it("shows Hindi employee OTP feedback and restarts the pickup after exhaustion", async () => {
  act(() => setLanguage("hi"));
  const deposition = pickupFixture();
  const rejected = vi.fn();
  await open("/cms?tab=pickup", [
    pickupLookup,
    pickupQuote,
    http.post(`${pickupBase}/depositions`, () => HttpResponse.json(deposition, { status: 201 })),
    http.post(`${pickupBase}/depositions/${pickupId}/verify`, () => {
      rejected();
      if (rejected.mock.calls.length < 3)
        return HttpResponse.json({
          ...deposition,
          reason: "CMS_DEPOSITION_OTP_INVALID",
          message: "कर्मचारी का OTP गलत है।",
          challenge: { ...deposition.challenge, attemptsLeft: 3 - rejected.mock.calls.length },
        });
      return HttpResponse.json({
        ...deposition,
        status: "failed",
        completedAt: new Date().toISOString(),
        reason: "CMS_DEPOSITION_RESTART",
        challenge: null,
        message: "नया नकद पिकअप शुरू करें।",
      });
    }),
  ]);
  await pickupTpin();
  expect(screen.getByTestId("cms-navigation-tab-pickup")).toHaveTextContent("नकद पिकअप");
  for (const left of [2, 1, 0]) {
    await screen.findByTestId("cms-pickup-otp-input");
    editPickup("otp", "000000");
    fireEvent.click(screen.getByTestId("cms-pickup-otp-verify"));
    if (left) {
      await waitFor(() =>
        expect(screen.getByTestId("cms-pickup-otp-attempts")).toHaveTextContent(
          `शेष प्रयास: ${left}`,
        ),
      );
      expect(screen.getByText("कर्मचारी का OTP गलत है।")).toBeVisible();
    }
  }
  expect(await screen.findByText("नया नकद पिकअप शुरू करें।")).toBeVisible();
  const result = screen.getByTestId("cms-pickup-result-failed");
  fireEvent.click(within(result).getByRole("button", { name: "हो गया" }));
  expect(screen.getByTestId("cms-pickup-employee-input")).toHaveValue("");
});

it("empties and masks the TPIN on leaving Collect and keeps the draft", async () => {
  await open();
  await selectBiller("Example Finance");
  fill("Loan reference", "LOAN1000");
  fill("Registered mobile", "9000000000");
  fireEvent.click(button("Next"));
  await screen.findByText("Amount due");
  fireEvent.click(button("Next"));
  await screen.findByTestId("cms-collect-review");
  fill("TPIN", "1357");
  fireEvent.click(screen.getByTestId("cms-collect-tpin-visibility"));
  expect(screen.getByLabelText("TPIN")).toHaveAttribute("type", "text");
  fireEvent.click(screen.getByRole("tab", { name: "Today" }));
  fireEvent.click(await screen.findByRole("tab", { name: "Collect" }));
  expect(await screen.findByTestId("cms-collect-review")).toBeVisible();
  expect(screen.getByLabelText("TPIN")).toHaveValue("");
  expect(screen.getByLabelText("TPIN")).toHaveAttribute("type", "password");
  expect(screen.getByText("LOAN1000")).toBeVisible();
});
