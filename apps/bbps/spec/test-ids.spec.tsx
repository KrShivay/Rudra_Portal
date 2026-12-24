import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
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

it("exposes stable test IDs on the bill payment flow", async () => {
  server.use(...createHandlers(apiUrl));
  await fetch(apiUrl + "/portal/auth/v1/login", { method: "POST" });
  const router = createMemoryRouter(routes.routes, {
    initialEntries: ["/bbps"],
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

  for (const id of ["bbps-page", "bbps-pay-panel", "bbps-today-panel", "bbps-complaints-panel"])
    expect(await screen.findByTestId(id)).toBeInTheDocument();
  expect(await screen.findByTestId("bbps-form")).toBeInTheDocument();
  expect(await screen.findByTestId("bbps-categories")).toBeInTheDocument();
  fireEvent.click(await screen.findByTestId("bbps-category-electricity"));
  expect(await screen.findByTestId("bbps-biller-picker")).toBeInTheDocument();
  expect(screen.getByTestId("bbps-biller-search")).toBeInTheDocument();
  expect(screen.getByTestId("bbps-biller-back-button")).toBeInTheDocument();
});
