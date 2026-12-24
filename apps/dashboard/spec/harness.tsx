import { afterAll, afterEach, beforeAll, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider, type RouteObject } from "react-router-dom";
import type { RequestHandler } from "msw";
import { setupServer } from "msw/node";
import { createHandlers } from "@rd/api-client/mocks";
import { ApiStoreProvider, ConfigProvider, RequireActive, SessionProvider } from "@rd/platform";
import { ThemeProvider } from "@rd/ui";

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

export const apiUrl = "http://localhost:3001";
const config = { apiUrl, remotes: {}, flags: {} };
export const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

export async function open(
  Screen: NonNullable<RouteObject["Component"]>,
  {
    url = "/",
    home,
    auth = "success",
    statement,
    handlers = [],
    requireActive = false,
  }: {
    url?: string;
    home?: Parameters<typeof createHandlers>[2];
    auth?: Parameters<typeof createHandlers>[1];
    statement?: Parameters<typeof createHandlers>[3];
    handlers?: RequestHandler[];
    requireActive?: boolean;
  } = {},
) {
  server.use(...handlers, ...createHandlers(apiUrl, auth, home, statement));
  const response = await fetch(`${apiUrl}/portal/auth/v1/login`, { method: "POST" });
  expect(response.ok).toBe(true);
  const router = createMemoryRouter(
    [
      {
        path: "*",
        element: requireActive ? (
          <RequireActive>
            <Screen />
          </RequireActive>
        ) : (
          <Screen />
        ),
      },
    ],
    { initialEntries: [url] },
  );
  const view = render(
    <ThemeProvider>
      <ConfigProvider config={config}>
        <ApiStoreProvider>
          <SessionProvider>
            <RouterProvider router={router} future={{ v7_startTransition: true }} />
          </SessionProvider>
        </ApiStoreProvider>
      </ConfigProvider>
    </ThemeProvider>,
  );
  return { ...view, router };
}
