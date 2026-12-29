import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { http, HttpResponse } from "msw";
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
const config = { apiUrl, remotes: {}, flags: {} };
const server = setupServer();
const known = "9876543210";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

async function open(overrides: Parameters<typeof server.use> = []) {
  server.use(...overrides, ...createHandlers(apiUrl));
  await fetch(apiUrl + "/portal/auth/v1/login", { method: "POST" });
  const router = createMemoryRouter(routes.routes, {
    initialEntries: ["/dmt"],
    future: { v7_relativeSplatPath: true },
  });
  render(
    <ThemeProvider>
      <ToastProvider>
        <ConfigProvider config={config}>
          <ApiStoreProvider>
            <SessionProvider>
              <main>
                <RouterProvider router={router} future={{ v7_startTransition: true }} />
              </main>
            </SessionProvider>
          </ApiStoreProvider>
        </ConfigProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
  return router;
}

async function lookupKnown() {
  const input = await screen.findByLabelText("Customer mobile number", {
    exact: false,
    selector: "input",
  });
  fireEvent.change(input, { target: { value: known } });
  fireEvent.click(screen.getByRole("button", { name: "Look up" }));
}

it("shows step-0 guidance before RMN entry and stretches the sender card (issues 3, 13)", async () => {
  await open();
  const guide = await screen.findByRole("region", { name: "Money transfer guide" });
  expect(guide).toHaveTextContent("Before you start");
  expect(
    within(guide)
      .getAllByRole("term")
      .map((term) => term.textContent),
  ).toEqual(["Sender lookup", "Monthly limit", "Transfer modes"]);
  act(() => setLanguage("hi"));
  expect(guide).toHaveTextContent("शुरू करने से पहले");
  act(() => setLanguage("en"));
  const mobileInput = screen.getByLabelText("Customer mobile number", {
    exact: false,
    selector: "input",
  });
  const form = mobileInput.closest("form")!;
  expect(getComputedStyle(form).width).toBe("100%");

  await lookupKnown();
  const card = await screen.findByRole("region", { name: "Sender details" });
  expect(getComputedStyle(card).width).toBe("100%");
  expect(within(card).getByText("Active")).toBeVisible();
  // Identity, status and the next actions sit together.
  expect(within(card).getByRole("button", { name: "Change mobile number" })).toBeVisible();
  expect(within(card).getByRole("button", { name: "Complete Aadhaar KYC" })).toBeVisible();
});

it("shows empty-state Add beneficiary action and flex:1 search, and guards Add/Delete dialogs (issues 4, 5, R36)", async () => {
  await open([
    http.post(`${apiUrl}/portal/dmt/v1/senders/beneficiaries/lookup`, () =>
      HttpResponse.json({ items: [] }),
    ),
  ]);
  await lookupKnown();
  await screen.findByRole("region", { name: "Sender details" });
  fireEvent.click(screen.getByRole("button", { name: "Next" }));

  expect(await screen.findByText("No beneficiaries yet")).toBeVisible();
  const searchBox = screen.getByRole("combobox", { name: "Search beneficiaries" });
  const searchWrapper = searchBox.closest(".MuiAutocomplete-root")!.parentElement!;
  expect(getComputedStyle(searchWrapper).flexGrow).toBe("1");

  const addButtons = screen.getAllByRole("button", { name: "Add beneficiary" });
  expect(addButtons).toHaveLength(2);
  fireEvent.click(addButtons[1]);

  const dialog = await screen.findByRole("dialog", { name: "Add beneficiary" });
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(screen.getByRole("dialog", { name: "Add beneficiary" })).toBeVisible();

  const backdrop = document.querySelector(".MuiBackdrop-root");
  if (backdrop) fireEvent.click(backdrop);
  expect(screen.getByRole("dialog", { name: "Add beneficiary" })).toBeVisible();

  // Bank account inputs are masked by default with toggle (issue 2)
  const accountInput = within(dialog).getByLabelText("Account number", { selector: "input" });
  const confirmInput = within(dialog).getByLabelText("Confirm account number", {
    selector: "input",
  });
  expect(accountInput).toHaveAttribute("type", "password");
  expect(confirmInput).toHaveAttribute("type", "password");
  fireEvent.click(within(dialog).getByRole("button", { name: "Show Account number" }));
  expect(accountInput).toHaveAttribute("type", "text");

  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("renders Verify & add bank details as KeyValueList rows and warns on holder-name mismatch (issues 6, 7, R19)", async () => {
  await open();
  await lookupKnown();
  await screen.findByRole("region", { name: "Sender details" });
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  fireEvent.click(await screen.findByRole("button", { name: "Add beneficiary" }));

  const addDialog = await screen.findByRole("dialog", { name: "Add beneficiary" });
  fireEvent.change(within(addDialog).getByLabelText("Beneficiary name", { selector: "input" }), {
    target: { value: "Entered Name" },
  });
  fireEvent.change(within(addDialog).getByLabelText("Account number", { selector: "input" }), {
    target: { value: "123456789042" },
  });
  fireEvent.change(
    within(addDialog).getByLabelText("Confirm account number", { selector: "input" }),
    { target: { value: "123456789042" } },
  );
  fireEvent.change(within(addDialog).getByLabelText("IFSC", { selector: "input" }), {
    target: { value: "FICT0000001" },
  });
  await within(addDialog).findByText(/Fictional Bank/);
  fireEvent.click(within(addDialog).getByRole("button", { name: "Verify & add" }));

  const verifyDialog = await screen.findByRole("dialog", { name: "Verify & add" });
  const dtLabels = Array.from(verifyDialog.querySelectorAll("dt")).map((el) => el.textContent);
  expect(dtLabels).toEqual(["Name", "Bank", "Account number", "IFSC"]);
  const firstDt = verifyDialog.querySelector("dt")!;
  const firstDd = verifyDialog.querySelector("dd")!;
  expect(getComputedStyle(firstDt).fontWeight).toBe("600");
  expect(getComputedStyle(firstDd).fontWeight).toBe("400");

  await within(verifyDialog).findByText(/A verification fee/);
  fireEvent.click(within(verifyDialog).getByRole("button", { name: "Continue to TPIN" }));
  const tpinDialog = await screen.findByRole("dialog", { name: "Confirm with TPIN" });
  fireEvent.change(within(tpinDialog).getByLabelText("TPIN", { exact: true }), {
    target: { value: "135790" },
  });
  fireEvent.click(within(tpinDialog).getByRole("button", { name: /^Confirm$/ }));

  const resultDialog = await screen.findByRole("dialog", { name: "Account holder name differs" });
  expect(screen.queryByRole("dialog", { name: "Verification successful" })).toBeNull();
  expect(within(resultDialog).getByRole("alert")).toHaveTextContent(
    /Entered name: Entered Name\. Bank account holder: ASHA FICTIONAL\./,
  );
});

it("offers New transfer after closing a final result, and keeps Check status for pending (issue 10, 9, R23)", async () => {
  await open();
  await lookupKnown();
  await screen.findByRole("region", { name: "Sender details" });
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  fireEvent.click(await screen.findByRole("radio", { name: "Ravi Fictional" }));
  fireEvent.click(screen.getByRole("button", { name: "Next" }));

  const amountInput = await screen.findByLabelText("Amount (₹)", { selector: "input" });
  fireEvent.change(amountInput, { target: { value: "1000" } });
  expect(screen.queryByRole("region", { name: "Fee quote" })).toBeNull();
  await screen.findByText(/After this transfer/);
  fireEvent.click(screen.getByRole("button", { name: /Review and confirm/ }));

  const confirmRegion = await screen.findByRole("region", { name: "Confirm" });
  expect(within(confirmRegion).getByRole("region", { name: "Fee quote" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Continue to TPIN" }));

  const tpinDialog = await screen.findByRole("dialog", { name: "Confirm with TPIN" });
  fireEvent.change(within(tpinDialog).getByLabelText("TPIN", { exact: true }), {
    target: { value: "135790" },
  });
  fireEvent.click(within(tpinDialog).getByRole("button", { name: /^Confirm$/ }));

  const resultDialog = await screen.findByRole("dialog", { name: "Transfer successful" });
  fireEvent.click(within(resultDialog).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  const newTransferBtn = await screen.findByRole("button", { name: "New transfer" });
  expect(screen.getByRole("button", { name: "View result" })).toBeVisible();
  fireEvent.click(newTransferBtn);
  expect(
    await screen.findByLabelText("Customer mobile number", { exact: false, selector: "input" }),
  ).toHaveValue("");
});

it("does not offer New transfer on locked Review after closing a pending result (issue 10)", async () => {
  await open([
    http.post(`${apiUrl}/portal/transactions/v1/transactions`, () =>
      HttpResponse.json(
        {
          id: "00000000-0000-4000-8000-000000000901",
          service: "bc",
          amount: 102_000,
          state: "pending",
          createdAt: new Date().toISOString(),
          reason: null,
        },
        { status: 201 },
      ),
    ),
  ]);
  await lookupKnown();
  await screen.findByRole("region", { name: "Sender details" });
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  fireEvent.click(await screen.findByRole("radio", { name: "Ravi Fictional" }));
  fireEvent.click(screen.getByRole("button", { name: "Next" }));

  fireEvent.change(await screen.findByLabelText("Amount (₹)", { selector: "input" }), {
    target: { value: "1000" },
  });
  await screen.findByText(/After this transfer/);
  fireEvent.click(screen.getByRole("button", { name: /Review and confirm/ }));
  await screen.findByRole("region", { name: "Confirm" });
  fireEvent.click(screen.getByRole("button", { name: "Continue to TPIN" }));

  const tpinDialog = await screen.findByRole("dialog", { name: "Confirm with TPIN" });
  fireEvent.change(within(tpinDialog).getByLabelText("TPIN", { exact: true }), {
    target: { value: "135790" },
  });
  fireEvent.click(within(tpinDialog).getByRole("button", { name: /^Confirm$/ }));

  const pendingDialog = await screen.findByRole("dialog", { name: "Transfer pending" });
  fireEvent.click(within(pendingDialog).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

  expect(screen.getByRole("button", { name: "Check status" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "New transfer" })).toBeNull();
});
