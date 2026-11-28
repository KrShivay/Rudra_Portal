import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

async function open(path = "/pg", overrides: RequestHandler[] = []) {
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
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

it("validates BIN input and displays the card network and type before quoting", async () => {
  await open();
  const bin = await screen.findByLabelText("First 6–8 digits of the card", {}, { timeout: 4000 });
  expect(screen.queryByText("Available balance")).toBeNull();
  expect(screen.queryByRole("region", { name: "Wallet balance" })).toBeNull();
  expect(bin).toHaveAttribute("maxlength", "8");
  fireEvent.click(button("Next"));
  expect(screen.getByText(/Enter the first 6–8 digits of the card\./)).toBeVisible();
  await waitFor(() => expect(button("Next")).toBeEnabled());
  fill("First 6–8 digits of the card", "400000");
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Visa debit card")).toBeVisible();
  expect(screen.getByLabelText("Amount (₹)")).toHaveValue("");
}, 8000);

it("registers and verifies a masked settlement beneficiary", async () => {
  await open("/pg?tab=accounts");
  await screen.findByRole("heading", { name: "Add beneficiary" });
  fill("Account holder name", "Demo Account");
  fill("Account number", "123456789012");
  fill("IFSC", "FICT0000001");
  fireEvent.click(button("Request verification OTP"));
  await screen.findByRole("heading", { name: "Verify beneficiary" });
  fill("Beneficiary OTP", "123456");
  fireEvent.click(button("Confirm"));
  expect(await screen.findByText("Beneficiary verified.")).toBeVisible();
  expect(screen.getByText(/•••• 9012/)).toBeVisible();
  expect(screen.queryByText("123456789012")).not.toBeInTheDocument();
});

it("polls Core-derived status after return and opens the payment receipt", async () => {
  const id = "42953e99-d24f-4878-a13e-832729b77916";
  const at = new Date().toISOString();
  let calls = 0;
  await open(`/pg/return?id=${id}&status=failed`, [
    http.get(`${apiUrl}/v1/pg/payments/${id}`, () => {
      calls += 1;
      return HttpResponse.json({
        id,
        amount: 50_000,
        fee: 500,
        settlementAmount: 49_500,
        method: "net_banking",
        card: null,
        accountId: null,
        accountLast4: null,
        providerRef: calls === 1 ? null : "DEMO-PG",
        createdAt: at,
        expiresAt: at,
        completedAt: calls === 1 ? null : at,
        reason: null,
        status: calls === 1 ? "pending" : "success",
      });
    }),
  ]);
  expect(await screen.findByText("Payment pending")).toBeVisible();
  expect(await screen.findByText("Payment successful", {}, { timeout: 4000 })).toBeVisible();
  fireEvent.click(button("View receipt"));
  expect(await screen.findByRole("dialog", { name: "Card payments receipt" })).toBeVisible();
}, 8000);

it("rejects unsafe gateway URLs and parses exact paise", async () => {
  const { hostedUrl, parsePaise } = await import("../src/pg");
  expect(() => hostedUrl("javascript:alert(1)")).toThrow();
  expect(() => hostedUrl("http://payment.example.test/")).toThrow();
  expect(hostedUrl("https://payment.example.test/checkout")).toBe(
    "https://payment.example.test/checkout",
  );
  expect(parsePaise("500.01")).toBe(50_001);
  expect(parsePaise("12.345")).toBeUndefined();
});

it("shows the exact net wallet credit at review without a repeated balance card", async () => {
  await open();
  await screen.findByLabelText("First 6–8 digits of the card");
  fill("First 6–8 digits of the card", "400000");
  fireEvent.click(button("Next"));
  await screen.findByLabelText("Amount (₹)");
  fill("Amount (₹)", "500");
  fireEvent.mouseDown(screen.getByLabelText("Settlement destination"));
  fireEvent.click(await screen.findByRole("option", { name: "Agent wallet" }));
  fireEvent.click(button("Next"));
  const credit = await screen.findByText("Wallet credit");
  expect(credit.nextElementSibling?.textContent).toMatch(/₹/);
  expect(screen.getByText("Net settlement").nextElementSibling?.textContent).toBe(
    credit.nextElementSibling?.textContent,
  );
  expect(screen.queryByText("Available balance")).toBeNull();
});

it("links to All reports from Today and redirects legacy ?tab=reports URLs", async () => {
  await open("/pg?tab=today");
  await screen.findByRole("heading", { name: "Today's payments" });
  expect(screen.queryByRole("tab", { name: "Reports" })).toBeNull();
  expect(screen.queryByLabelText("From date (IST)")).toBeNull();
  expect(screen.getByRole("link", { name: "All reports" })).toHaveAttribute(
    "href",
    "/reports?service=pg",
  );

  const router = await open("/pg?tab=reports");
  expect(await screen.findByTestId("shared-reports")).toBeVisible();
  expect(router.state.location.pathname + router.state.location.search).toBe("/reports?service=pg");
});

it("shows unknown-status guidance on an unresolved PG session, reuses the key on retry, and keeps 4xx rejections", async () => {
  const keys: Array<string | null> = [];
  let attempt = 0;
  const sessionId = "42953e99-d24f-4878-a13e-832729b77917";
  const at = new Date().toISOString();
  await open("/pg", [
    http.post(`${apiUrl}/v1/pg/sessions`, ({ request }) => {
      keys.push(request.headers.get("Idempotency-Key"));
      attempt++;
      if (attempt === 1) return HttpResponse.error();
      if (attempt === 2) {
        return HttpResponse.json(
          { code: "PG_ACCOUNT_NOT_ACTIVE", detail: "The selected settlement account is inactive." },
          { status: 409 },
        );
      }
      return HttpResponse.json(
        {
          id: sessionId,
          amount: 50_000,
          fee: 500,
          settlementAmount: 49_500,
          method: "card",
          card: { network: "Visa", type: "debit" },
          accountId: null,
          accountLast4: null,
          providerRef: null,
          createdAt: at,
          expiresAt: at,
          completedAt: null,
          reason: null,
          status: "pending",
          redirectUrl: null,
        },
        { status: 201 },
      );
    }),
    http.get(`${apiUrl}/v1/pg/payments/${sessionId}`, () =>
      HttpResponse.json({
        id: sessionId,
        amount: 50_000,
        fee: 500,
        settlementAmount: 49_500,
        method: "card",
        card: { network: "Visa", type: "debit" },
        accountId: null,
        accountLast4: null,
        providerRef: null,
        createdAt: at,
        expiresAt: at,
        completedAt: null,
        reason: null,
        status: "pending",
      }),
    ),
  ]);

  await screen.findByLabelText("First 6–8 digits of the card");
  fill("First 6–8 digits of the card", "400000");
  fireEvent.click(button("Next"));
  await screen.findByLabelText("Amount (₹)");
  fill("Amount (₹)", "500");
  fireEvent.mouseDown(screen.getByLabelText("Settlement destination"));
  fireEvent.click(await screen.findByRole("option", { name: "Agent wallet" }));
  fireEvent.click(button("Next"));
  await screen.findByLabelText("TPIN");

  fill("TPIN", "135790");
  fireEvent.click(button("Open payment gateway"));
  expect(
    await screen.findByText(/status is unknown.*Do not pay again.*Today or Reports/i),
  ).toBeVisible();

  fill("TPIN", "135790");
  fireEvent.click(button("Open payment gateway"));
  expect(await screen.findByText("The selected settlement account is inactive.")).toBeVisible();
  expect(screen.queryByText(/status is unknown/i)).toBeNull();

  fill("TPIN", "135790");
  fireEvent.click(button("Open payment gateway"));
  expect(await screen.findByText("Payment pending")).toBeVisible();
  expect(keys).toEqual([expect.stringMatching(/^[\da-f-]{36}$/), keys[0], keys[0]]);
});
