import { fireEvent, render, screen } from "@testing-library/react";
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
  const router = createMemoryRouter(routes.routes, {
    initialEntries: [path],
    future: { v7_relativeSplatPath: true },
  });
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
}

const button = (name: string) => screen.getByRole("button", { name });
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label, { exact: false }), { target: { value } });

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
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Service fee")).toBeVisible();
  expect(screen.getByText("₹152.50")).toBeVisible();
});

it("retains the applied IST report dates while switching tabs", async () => {
  await open("/cms?tab=reports");
  await screen.findByLabelText("From date (IST)");
  fill("From date (IST)", "2026-10-01");
  fill("To date (IST)", "2026-10-02");
  fireEvent.click(button("Apply dates"));
  fireEvent.click(screen.getByRole("tab", { name: "Today" }));
  fireEvent.click(screen.getByRole("tab", { name: "Reports" }));
  expect(await screen.findByLabelText("From date (IST)")).toHaveValue("2026-10-01");
  expect(screen.getByLabelText("To date (IST)")).toHaveValue("2026-10-02");
});
