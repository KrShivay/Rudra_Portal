import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
  const login = await fetch(`${apiUrl}/portal/auth/v1/login`, { method: "POST" });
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
  fireEvent.change(screen.getByLabelText(label, { exact: false, selector: "input, textarea" }), {
    target: { value },
  });

async function pickMember(name: RegExp) {
  const picker = await screen.findByRole("combobox", { name: "Network agent" });
  expect(screen.queryByText("Available balance")).toBeNull();
  expect(screen.queryByRole("region", { name: "Wallet balance" })).toBeNull();
  fireEvent.mouseDown(picker);
  fireEvent.keyDown(picker, { key: "ArrowDown" });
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
  expect(screen.getByText("Two hundred fifty rupees and fifty paise")).toBeVisible();
  fill("Remarks (optional)", "Float top-up");
  fireEvent.click(button("Next"));
  expect(await screen.findByRole("region", { name: "Transfer breakdown" })).toHaveTextContent(
    "Total wallet debit",
  );
  // The debit is visible, so the projected balance must stay hidden until asked for.
  expect(screen.getByText(/After this transfer/)).not.toHaveTextContent(/\d/);
  fill("TPIN", "111111");
  fireEvent.click(button("Confirm transfer"));
  expect(await screen.findByText("The TPIN you entered is incorrect.")).toBeVisible();
  expect(screen.getByLabelText("TPIN")).toHaveValue("");
  fill("TPIN", "135790");
  fireEvent.click(button("Confirm transfer"));
  expect(await screen.findByRole("dialog", { name: "Credit to network" })).toBeVisible();
  fireEvent.click(button("Invoice"));
  expect(await screen.findByRole("dialog", { name: "Payment receipt" })).toBeVisible();
  expect(screen.getByText("Float top-up")).toBeVisible();
});

it("locks the submitted transfer and retries the same details and key with a fresh TPIN", async () => {
  const attempts: { key: string | null; body: unknown }[] = [];
  await open("/network", [
    http.post(`${apiUrl}/portal/network/v1/transfers`, async ({ request }) => {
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
  expect(screen.getByText("Two hundred fifty rupees and fifty paise")).toBeVisible();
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
  expect(await screen.findByText("Network transfer failed.")).toBeVisible();
  expect(screen.getByText(/^Ref 10000001/)).toBeVisible();
});

it("shows only received credits to an agent who is not a distributor", async () => {
  window.history.replaceState({}, "", "/");
  await open();
  expect(await screen.findByText("Received credits")).toBeVisible();
  expect(screen.getByText("See wallet credits received from your network.")).toBeVisible();
  expect(screen.queryByText(/Send wallet credit/)).toBeNull();
});

it("shows only Today transfers with an All reports link and no Reports toggle", async () => {
  await open();
  const link = await screen.findByRole("link", { name: "All reports" });
  expect(link).toHaveAttribute("href", "/reports?service=network");
  expect(screen.queryByRole("button", { name: "Reports" })).toBeNull();
  expect(screen.queryByLabelText("From date (IST)")).toBeNull();
});

it("surfaces a polling failure alert on a pending network transfer and recovers via Check status", async () => {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const pending = {
    id,
    kind: "inter_network" as const,
    direction: "sent" as const,
    counterparty: { id: "agent-other", name: "Other Agent", mobile: "9000000070" },
    amount: 9_902,
    fee: 200,
    total: 10_102,
    remarks: null,
    status: "pending" as const,
    reason: null,
    createdAt,
    completedAt: null,
  };
  let calls = 0;
  await open("/network?tab=inter_network", [
    http.post(`${apiUrl}/portal/network/v1/transfers`, () =>
      HttpResponse.json(pending, { status: 201 }),
    ),
    http.get(`${apiUrl}/portal/network/v1/transfers/${id}`, () => {
      calls++;
      if (calls === 1) return HttpResponse.error();
      if (calls === 2) return HttpResponse.json(pending);
      return HttpResponse.json({
        ...pending,
        status: "success",
        completedAt: createdAt,
      });
    }),
  ]);
  await screen.findByLabelText("Agent ID or mobile", { exact: false });
  fill("Agent ID or mobile", "9000000070");
  fireEvent.click(button("Next"));
  await screen.findByLabelText("Amount (₹)");
  fill("Amount (₹)", "99.02");
  fireEvent.click(button("Next"));
  await screen.findByText("Service fee");
  fill("TPIN", "135790");
  fireEvent.click(button("Confirm transfer"));

  const dialog = await screen.findByRole("dialog", { name: "Inter-network transfer" });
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

it("hides the empty aside on step 0, shows inline errors with format hints, and masks TPIN", async () => {
  await open();
  await screen.findByRole("combobox", { name: "Network agent" });
  expect(screen.queryByRole("region", { name: "Service overview" })).toBeNull();
  expect(screen.getByText("Choose a consented network agent")).toBeVisible();
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Select a network agent.")).toBeVisible();
  expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Network agent" }));
  expect(screen.queryByRole("alert")).toBeNull();

  await pickMember(/Asha Fictional/);
  fireEvent.click(button("Next"));
  await screen.findByLabelText("Amount (₹)");
  expect(screen.getByText("Minimum ₹1, up to two decimal places")).toBeVisible();
  fill("Amount (₹)", "250.50");
  fireEvent.click(button("Next"));

  const tpinInput = await screen.findByLabelText("TPIN");
  expect(tpinInput).toHaveAttribute("type", "password");
  expect(screen.getByText("6-digit numeric TPIN")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Show TPIN" }));
  expect(tpinInput).toHaveAttribute("type", "text");
});

it("maps server fieldErrors onto the matching field and focuses it", async () => {
  await open("/network", [
    http.post(`${apiUrl}/portal/network/v1/quote`, () =>
      HttpResponse.json(
        {
          code: "VALIDATION_ERROR",
          detail: "Check the form fields.",
          fieldErrors: { amount: "Amount exceeds daily transfer limit" },
        },
        { status: 422 },
      ),
    ),
  ]);
  await screen.findByRole("combobox", { name: "Network agent" });
  await pickMember(/Asha Fictional/);
  fireEvent.click(button("Next"));
  const amountInput = await screen.findByLabelText("Amount (₹)");
  fill("Amount (₹)", "250");
  fireEvent.click(button("Next"));
  expect(await screen.findByText("Amount exceeds daily transfer limit")).toBeVisible();
  expect(document.activeElement).toBe(amountInput);
});

async function openReversal(overrides: RequestHandler[] = []) {
  await open("/network?tab=reversal", overrides);
  const eligible = await screen.findByRole("rowheader", { name: /Asha Fictional/ });
  const ineligible = screen.getByRole("rowheader", { name: /Bharat Sample/ });
  expect(within(ineligible.closest("tr")!).queryByRole("button")).toBeNull();
  expect(within(eligible.closest("tr")!).getByText("₹1,000.00")).toBeVisible();
  fireEvent.click(within(eligible.closest("tr")!).getByRole("button", { name: "Reverse" }));
  await screen.findByTestId("network-reversal-amount");
}

it("reverses whole rupees with TPIN and shows the reversal in Today and its payment receipt", async () => {
  await openReversal();
  fill("Amount (₹)", "20.50");
  fireEvent.change(screen.getByTestId("network-reversal-remarks"), { target: { value: "Float!" } });
  fireEvent.click(screen.getByTestId("network-reversal-next"));
  expect(await screen.findByText("Use up to 30 English letters, digits or spaces.")).toBeVisible();
  expect(screen.getByTestId("network-reversal-amount")).toHaveFocus();
  fill("Amount (₹)", "250");
  expect(screen.getByText("Two hundred fifty rupees")).toBeVisible();
  fireEvent.change(screen.getByTestId("network-reversal-remarks"), {
    target: { value: "Return float" },
  });
  fireEvent.click(screen.getByTestId("network-reversal-next"));
  const tpin = await screen.findByTestId("network-reversal-tpin");
  expect(screen.getByText("Member wallet debit")).toBeVisible();
  expect(screen.getByText("Your wallet credit")).toBeVisible();
  fireEvent.change(tpin, { target: { value: "135790" } });
  fireEvent.click(screen.getByTestId("network-reversal-submit"));
  const result = await screen.findByTestId("network-reversal-result");
  fireEvent.click(within(result).getByRole("button", { name: "Invoice" }));
  const receipt = await screen.findByRole("dialog", { name: "Payment receipt" });
  expect(within(receipt).getByText("Return float")).toBeVisible();
  fireEvent.click(within(receipt).getByTestId("payment-receipt-close"));
  const history = screen.getByTestId("network-history");
  expect(await within(history).findByText("+₹250.00")).toBeVisible();
});

it("polls the original reversal key after Core leaves the submit unconfirmed", async () => {
  const tracked: string[] = [];
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  let firstKey: string | null = null;
  await openReversal([
    http.post(`${apiUrl}/portal/network/v1/reversals`, ({ request }) => {
      firstKey = request.headers.get("idempotency-key");
      return HttpResponse.json(
        { status: "pending", message: "Network reversal is processing.", requestId: "req-test" },
        { status: 202 },
      );
    }),
    http.get(`${apiUrl}/portal/network/v1/reversals/by-key/:key`, ({ params }) => {
      tracked.push(String(params.key));
      if (tracked.length === 1) return HttpResponse.json({ transfer: null });
      return HttpResponse.json({
        transfer: {
          id,
          kind: "reversal",
          direction: "received",
          amount: 25000,
          fee: 0,
          total: 25000,
          counterparty: { id: crypto.randomUUID(), name: "Asha Fictional", mobile: "9000000010" },
          remarks: null,
          status: "success",
          reason: null,
          createdAt: now,
          completedAt: now,
        },
      });
    }),
  ]);
  fill("Amount (₹)", "250");
  fireEvent.click(screen.getByTestId("network-reversal-next"));
  fireEvent.change(await screen.findByTestId("network-reversal-tpin"), {
    target: { value: "135790" },
  });
  fireEvent.click(screen.getByTestId("network-reversal-submit"));
  const pending = await screen.findByTestId("network-reversal-feedback");
  expect(within(pending).getByText("Network reversal is processing.")).toBeVisible();
  fireEvent.click(within(pending).getByTestId("network-reversal-feedback-close"));
  expect(screen.getByTestId("network-reversal-tpin")).toHaveValue("");
  expect(screen.getByTestId("network-reversal-member-change")).toBeDisabled();
  const check = screen.getByTestId("network-reversal-check-status");
  await waitFor(() => expect(check).toBeEnabled());
  fireEvent.click(check);
  expect(await screen.findByTestId("network-reversal-result")).toBeVisible();
  expect(firstKey).toBeTruthy();
  expect(tracked).toEqual([firstKey, firstKey]);
});
