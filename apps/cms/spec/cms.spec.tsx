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

async function open(path = "/cms", overrides: RequestHandler[] = []) {
  server.use(...overrides, ...createHandlers(apiUrl));
  const login = await fetch(`${apiUrl}/v1/login`, { method: "POST" });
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
  expect(await screen.findByText("Total wallet debit")).toBeVisible();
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
  expect(await screen.findByRole("dialog", { name: "Cash collection receipt" })).toBeVisible();
  expect(screen.getAllByText("LOAN1000").length).toBeGreaterThan(0);
});

it("locks the submitted collection and retries the same details and key with a fresh TPIN", async () => {
  const attempts: { key: string | null; body: unknown }[] = [];
  await open("/cms", [
    http.post(`${apiUrl}/v1/cms/payments`, async ({ request }) => {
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
    http.post(`${apiUrl}/v1/cms/payments`, () => HttpResponse.json(pending, { status: 201 })),
    http.get(`${apiUrl}/v1/cms/payments/${id}`, () => {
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
      http.get(`${apiUrl}/v1/cms/payments`, () =>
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
    http.post(`${apiUrl}/v1/cms/fetch`, () =>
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
