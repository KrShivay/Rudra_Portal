import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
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
beforeEach(() => window.history.replaceState({}, "", "/?agentRoleMock=distributor"));
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  server.events.removeAllListeners();
});
afterAll(() => server.close());

async function open(path = "/network", overrides: RequestHandler[] = []) {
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

async function pickMember(name: RegExp) {
  const picker = await screen.findByRole("combobox", { name: "Network agent" });
  expect(screen.queryByText("Available balance")).toBeNull();
  expect(screen.queryByRole("region", { name: "Wallet balance" })).toBeNull();
  fireEvent.mouseDown(picker);
  fireEvent.click(await screen.findByRole("option", { name }));
}

it("sends credit to a consented agent and opens the invoice", async () => {
  await open();
  expect(
    await screen.findByText("Send wallet credit to your network or to another network."),
  ).toBeVisible();
  await pickMember(/Bharat Sample/);
  fireEvent.click(button("Next"));
  expect((await screen.findAllByText("Consent required")).length).toBeGreaterThan(0);
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Network agent" }));
  fireEvent.click(await screen.findByRole("option", { name: /Asha Fictional/ }));
  fireEvent.click(button("Next"));
  await screen.findByLabelText("Amount (₹)");
  expect(await screen.findByText(/Available to spend/)).toBeVisible();
  fill("Amount (₹)", "0.5");
  fireEvent.click(button("Next"));
  expect(
    await screen.findByText("Enter at least ₹1, with up to two decimal places."),
  ).toBeVisible();
  fill("Amount (₹)", "250.50");
  fill("Remarks (optional)", "Float top-up");
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Total wallet debit")).toBeVisible();
  fill("TPIN", "111111");
  fireEvent.click(button("Confirm transfer"));
  expect(await screen.findByText("The TPIN you entered is incorrect.")).toBeVisible();
  expect(screen.getByLabelText("TPIN")).toHaveValue("");
  fill("TPIN", "135790");
  fireEvent.click(button("Confirm transfer"));
  expect(await screen.findByRole("dialog", { name: "Credit to network" })).toBeVisible();
  fireEvent.click(button("Invoice"));
  expect(await screen.findByRole("dialog", { name: "Credit to network receipt" })).toBeVisible();
  expect(screen.getByText("Float top-up")).toBeVisible();
});

it("locks the submitted transfer and retries the same details and key with a fresh TPIN", async () => {
  const attempts: { key: string | null; body: unknown }[] = [];
  await open("/network", [
    http.post(`${apiUrl}/v1/network/transfers`, async ({ request }) => {
      attempts.push({
        key: request.headers.get("Idempotency-Key"),
        body: await request.clone().json(),
      });
      if (attempts.length === 1) return HttpResponse.error();
    }),
  ]);
  await pickMember(/Asha Fictional/);
  fireEvent.click(button("Next"));
  await screen.findByLabelText("Amount (₹)");
  fill("Amount (₹)", "250.50");
  fill("Remarks (optional)", "Float top-up");
  fireEvent.click(button("Next"));
  await screen.findByText("Total wallet debit");
  fill("TPIN", "111111");
  fireEvent.click(button("Confirm transfer"));

  expect(await screen.findByText(/Details are locked/)).toBeVisible();
  expect(button("Change Recipient")).toBeDisabled();
  fireEvent.click(button("Change Recipient"));
  expect(screen.getByText("Float top-up")).toBeVisible();
  expect(screen.getByRole("tab", { name: "Inter-network transfer" })).toBeDisabled();
  expect(screen.getByLabelText("TPIN")).toHaveValue("");
  fireEvent.click(button("Retry same transfer"));
  expect(attempts).toHaveLength(1);
  fill("TPIN", "135790");
  fireEvent.click(button("Retry same transfer"));
  expect(await screen.findByRole("dialog", { name: "Credit to network" })).toBeVisible();
  expect(attempts).toHaveLength(2);
  expect(attempts[0]!.key).toBeTruthy();
  expect(attempts[1]).toEqual({
    ...attempts[0],
    body: { ...(attempts[0]!.body as object), tpin: "135790" },
  });
});

it("looks up an agent in another network, shows the fee and a declined result", async () => {
  await open("/network?tab=inter_network");
  await screen.findByLabelText("Agent ID or mobile", { exact: false });
  fill("Agent ID or mobile", "9000000099");
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Recipient not found")).toBeVisible();
  fill("Agent ID or mobile", "9000000070");
  fireEvent.click(button("Next"));
  await screen.findByLabelText("Amount (₹)");
  fill("Amount (₹)", "99.01");
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Service fee")).toBeVisible();
  expect(screen.getByText("₹101.01")).toBeVisible();
  fill("TPIN", "135790");
  fireEvent.click(button("Confirm transfer"));
  expect(await screen.findByText("The transfer was declined.")).toBeVisible();
});

it("shows only received credits to an agent who is not a distributor", async () => {
  window.history.replaceState({}, "", "/");
  await open();
  expect(await screen.findByText("Received credits")).toBeVisible();
  expect(screen.getByText("See wallet credits received from your network.")).toBeVisible();
  expect(screen.queryByText(/Send wallet credit/)).toBeNull();
});

it("retains the applied IST report dates while switching between Today and Reports", async () => {
  await open();
  fireEvent.click(await screen.findByRole("button", { name: "Reports" }));
  fill("From date (IST)", "2026-10-01");
  fill("To date (IST)", "2026-10-02");
  fireEvent.click(button("Apply dates"));
  expect(await screen.findByText("No transfers for this period")).toBeVisible();
  expect(screen.getByLabelText("From date (IST)")).toHaveValue("2026-10-01");
});
