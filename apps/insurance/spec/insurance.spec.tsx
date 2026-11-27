import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import type { RequestHandler } from "msw";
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
  expect(await screen.findByText("Total wallet debit")).toBeVisible();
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
  expect(await screen.findByRole("dialog", { name: "LIC premium receipt" })).toBeVisible();
  expect(screen.getByText("LIC premium receipt")).toBeVisible();
  expect(screen.getAllByText("123456780").length).toBeGreaterThan(0);
});

it("displays an already-paid response and keeps the agent on lookup", async () => {
  await open();
  await fillLookup("123456704");
  expect(await screen.findByText("This LIC premium has already been paid")).toBeVisible();
  expect(screen.getByLabelText("Policy number")).toHaveValue("123456704");
  expect(screen.queryByLabelText("TPIN")).toBeNull();
});
