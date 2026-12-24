import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, vi } from "vitest";
import { render } from "@testing-library/react";
import { setupServer } from "msw/node";
import { createApiStore } from "@rd/api-client";
import { createHandlers } from "@rd/api-client/mocks";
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
export const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

export async function signIn() {
  server.use(...createHandlers(apiUrl));
  await fetch(apiUrl + "/portal/auth/v1/login", { method: "POST" });
}

export function show(
  children: ReactNode,
  store = createApiStore({ apiUrl, onUnauthorized: vi.fn() }),
  initialEntries = ["/"],
) {
  return render(
    <Provider store={store}>
      <ThemeProvider>
        <MemoryRouter
          initialEntries={initialEntries}
          future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
        >
          {children}
        </MemoryRouter>
      </ThemeProvider>
    </Provider>,
  );
}
