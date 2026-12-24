import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { http, HttpResponse } from "msw";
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
const config = { apiUrl, remotes: {}, flags: {} };
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());

it("exposes stable test IDs on the recharge flow", async () => {
  server.use(
    http.get(apiUrl + "/portal/recharge/v1/suggestions", () => HttpResponse.json({ popular: [] })),
    ...createHandlers(apiUrl),
  );
  await fetch(apiUrl + "/portal/auth/v1/login", { method: "POST" });
  const router = createMemoryRouter(routes.routes, {
    initialEntries: ["/recharge"],
    future: { v7_relativeSplatPath: true },
  });
  render(
    <ThemeProvider>
      <ConfigProvider config={config}>
        <ApiStoreProvider>
          <SessionProvider>
            <ToastProvider>
              <main>
                <RouterProvider router={router} future={{ v7_startTransition: true }} />
              </main>
            </ToastProvider>
          </SessionProvider>
        </ApiStoreProvider>
      </ConfigProvider>
    </ThemeProvider>,
  );

  for (const id of [
    "recharge-page",
    "recharge-form",
    "recharge-step-number",
    "recharge-number-input",
    "recharge-operator-select",
    "recharge-circle-select",
    "recharge-panel-flow",
    "recharge-panel-today",
  ])
    expect(await screen.findByTestId(id)).toBeInTheDocument();

  fireEvent.change(screen.getByTestId("recharge-number-input"), {
    target: { value: "9876543210" },
  });
  await waitFor(() =>
    expect(screen.getByTestId("recharge-operator-select")).toHaveValue("EXAMPLE"),
  );
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(await screen.findByTestId("recharge-step-amount")).toBeInTheDocument();
  expect(screen.getByTestId("recharge-amount-input")).toBeInTheDocument();
  fireEvent.click(screen.getByTestId("recharge-browse-plans-button"));
  expect(await screen.findByTestId("recharge-plans-dialog")).toBeInTheDocument();
  expect(screen.getByTestId("recharge-plans-search")).toBeInTheDocument();
  expect(screen.getByTestId("recharge-plans-close-button")).toBeInTheDocument();
});
