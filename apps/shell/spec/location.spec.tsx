import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { ApiStoreProvider, ConfigProvider, SessionProvider } from "@rd/platform";
import { setGeoFix } from "@rd/api-client";
import { ThemeModeProvider, ToastProvider } from "@rd/ui";
import { Shell } from "../src/Shell";
import type { RemoteRuntime } from "../src/remotes";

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
const server = setupServer(
  http.get(`${apiUrl}/portal/auth/v1/me`, () => new HttpResponse(null, { status: 401 })),
  http.get(`${apiUrl}/portal/auth/v1/captcha`, () =>
    HttpResponse.json({
      id: "cap-1",
      image:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      length: 5,
      expiresIn: 120,
    }),
  ),
);

const runtime: RemoteRuntime = {
  register: () => {},
  load: async () => ({ routes: { routes: [], services: [] } }),
};

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  setGeoFix(null);
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

function renderShell(path: string) {
  return render(
    <ThemeModeProvider>
      <ConfigProvider
        config={{
          apiUrl,
          remotes: { dashboard: "http://localhost:4201/mf-manifest.json" },
          flags: {},
        }}
      >
        <ApiStoreProvider>
          <ToastProvider>
            <SessionProvider>
              <Shell runtime={runtime} initialEntries={[path]} />
            </SessionProvider>
          </ToastProvider>
        </ApiStoreProvider>
      </ConfigProvider>
    </ThemeModeProvider>,
  );
}

it("blocks /login when geolocation is denied, while keeping /legal/privacy open", async () => {
  Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  Object.defineProperty(navigator, "geolocation", {
    value: {
      watchPosition: (_ok: PositionCallback, err?: PositionErrorCallback) => {
        err?.({ code: 1, message: "denied", PERMISSION_DENIED: 1 } as GeolocationPositionError);
        return 1;
      },
      clearWatch: () => {},
    },
    configurable: true,
  });

  renderShell("/login");
  expect(await screen.findByTestId("location-gate-status-denied")).toBeTruthy();
  expect(screen.getByTestId("location-gate")).toBeTruthy();
  expect(screen.getByTestId("location-gate-steps")).toBeTruthy();
  expect(screen.getByTestId("location-gate-retry")).toBeTruthy();
  expect(screen.queryByTestId("signin-submit")).toBeNull();

  cleanup();
  renderShell("/legal/privacy");
  expect(await screen.findByTestId("legal-back")).toBeTruthy();
  expect(screen.queryByTestId("location-gate")).toBeNull();
});

it("renders /login and sends X-Geo when geolocation is granted", async () => {
  let fixAt = 0;
  Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  Object.defineProperty(navigator, "geolocation", {
    value: {
      watchPosition: (ok: PositionCallback) => {
        const stamp = (fixAt = Date.now());
        ok({
          coords: {
            latitude: 12.9716,
            longitude: 77.5946,
            accuracy: 12,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
            toJSON: () => ({}),
          },
          timestamp: stamp,
          toJSON: () => ({}),
        });
        return 1;
      },
      clearWatch: () => {},
    },
    configurable: true,
  });

  let seenGeo: string | null = null;
  server.use(
    http.get(`${apiUrl}/portal/auth/v1/captcha`, ({ request }) => {
      seenGeo = request.headers.get("X-Geo");
      return HttpResponse.json({
        id: "cap-1",
        image:
          "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
        length: 5,
        expiresIn: 120,
      });
    }),
  );

  renderShell("/login");
  expect(await screen.findByTestId("signin-submit")).toBeTruthy();
  expect(screen.queryByTestId("location-gate")).toBeNull();
  expect(seenGeo).toBe(`12.9716,77.5946,12,${fixAt},precise`);
});
