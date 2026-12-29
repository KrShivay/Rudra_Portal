import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getGeoFix, setGeoFix } from "@rd/api-client";
import { portalBaseQuery } from "../../api-client/src/base-api";
import {
  LocationGate,
  detectLocationBrowser,
  useGeo,
  type LocationGateMessages,
} from "../src/index";

const messages: LocationGateMessages = {
  title: "Location required",
  reason: "Location is needed for security.",
  status: {
    asking: "Asking for location…",
    denied: "Location denied.",
    unavailable: "Location unavailable.",
    insecure: "Secure context required.",
  },
  stepsHeading: "Enable location",
  steps: {
    chromium: "Allow in Chrome/Edge.",
    safari: "Allow in Safari.",
    firefox: "Allow in Firefox.",
    other: "Allow in browser settings.",
  },
  retry: "Retry",
};

function ProtectedChild() {
  const { status, fix } = useGeo();
  return (
    <div data-testid="protected-child">
      {status}:{fix?.latitude},{fix?.longitude}
    </div>
  );
}

describe("detectLocationBrowser", () => {
  it("detects chromium, safari, firefox, and generic fallback", () => {
    expect(detectLocationBrowser("Mozilla/5.0 Chrome/120.0.0.0 Safari/537.36")).toBe("chromium");
    expect(detectLocationBrowser("Mozilla/5.0 Edg/120.0.0.0")).toBe("chromium");
    expect(detectLocationBrowser("Mozilla/5.0 Version/17.0 Safari/605.1.15")).toBe("safari");
    expect(detectLocationBrowser("Mozilla/5.0 Firefox/121.0")).toBe("firefox");
    expect(detectLocationBrowser("CustomAgent/1.0")).toBe("other");
  });
});

describe("LocationGate", () => {
  const originalGeo = navigator.geolocation;
  const originalPermissions = navigator.permissions;
  const originalSecure = window.isSecureContext;

  afterEach(() => {
    cleanup();
    setGeoFix(null);
    Object.defineProperty(navigator, "geolocation", { value: originalGeo, configurable: true });
    Object.defineProperty(navigator, "permissions", {
      value: originalPermissions,
      configurable: true,
    });
    Object.defineProperty(window, "isSecureContext", { value: originalSecure, configurable: true });
    vi.restoreAllMocks();
  });

  it("shows insecure state when not in a secure context", () => {
    Object.defineProperty(window, "isSecureContext", { value: false, configurable: true });
    render(
      <LocationGate messages={messages}>
        <ProtectedChild />
      </LocationGate>,
    );
    expect(screen.getByTestId("location-gate")).toBeTruthy();
    expect(screen.getByTestId("location-gate-status-insecure")).toBeTruthy();
    expect(screen.queryByTestId("protected-child")).toBeNull();
  });

  it("shows unavailable state when geolocation API is missing", () => {
    Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
    Object.defineProperty(navigator, "geolocation", { value: undefined, configurable: true });
    render(
      <LocationGate messages={messages}>
        <ProtectedChild />
      </LocationGate>,
    );
    expect(screen.getByTestId("location-gate-status-unavailable")).toBeTruthy();
    expect(screen.getByTestId("location-gate-steps")).toBeTruthy();
    expect(screen.queryByTestId("protected-child")).toBeNull();
  });

  it("handles asking -> denied -> retry -> granted and updates api-client fix", async () => {
    Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
    let onSuccess: PositionCallback | undefined;
    let onError: PositionErrorCallback | undefined;
    const watchPosition = vi.fn((ok: PositionCallback, err?: PositionErrorCallback) => {
      onSuccess = ok;
      onError = err ?? undefined;
      return 1;
    });
    const clearWatch = vi.fn();
    Object.defineProperty(navigator, "geolocation", {
      value: { watchPosition, clearWatch },
      configurable: true,
    });
    let permState: PermissionState = "prompt";
    const permStatus = {
      get state() {
        return permState;
      },
      onchange: null as ((this: PermissionStatus, ev: Event) => void) | null,
    };
    Object.defineProperty(navigator, "permissions", {
      value: { query: vi.fn().mockResolvedValue(permStatus) },
      configurable: true,
    });

    render(
      <LocationGate messages={messages}>
        <ProtectedChild />
      </LocationGate>,
    );

    expect(watchPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({ enableHighAccuracy: false, maximumAge: 30_000 }),
    );
    expect(screen.getByTestId("location-gate-status-asking")).toBeTruthy();

    act(() => {
      onError?.({ code: 1, message: "denied", PERMISSION_DENIED: 1 } as GeolocationPositionError);
    });
    expect(screen.getByTestId("location-gate-status-denied")).toBeTruthy();
    expect(getGeoFix()).toBeNull();

    fireEvent.click(screen.getByTestId("location-gate-retry"));
    expect(watchPosition).toHaveBeenCalledTimes(2);
    const stamp = Date.now();

    act(() => {
      onSuccess?.({
        coords: {
          latitude: 12.9716,
          longitude: 77.5946,
          accuracy: 15,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: stamp,
        toJSON: () => ({}),
      });
    });

    await waitFor(() => expect(screen.getByTestId("protected-child")).toBeTruthy());
    expect(getGeoFix()).toEqual({
      latitude: 12.9716,
      longitude: 77.5946,
      accuracyM: 15,
      fixAt: stamp,
      precision: "precise",
    });

    // Revoking permission via permissions.query onchange re-blocks and clears fix.
    act(() => {
      permState = "denied";
      permStatus.onchange?.call(permStatus as unknown as PermissionStatus, new Event("change"));
    });
    expect(screen.getByTestId("location-gate-status-denied")).toBeTruthy();
    expect(getGeoFix()).toBeNull();
  });

  describe("fix age", () => {
    const position = (timestamp: number) =>
      ({
        coords: { latitude: 1, longitude: 2, accuracy: 10 },
        timestamp,
      }) as GeolocationPosition;
    function setup() {
      Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
      let onSuccess: PositionCallback = () => undefined;
      let renewOk: PositionCallback = () => undefined;
      let renewFail: PositionErrorCallback = () => undefined;
      const getCurrentPosition = vi.fn((ok: PositionCallback, err?: PositionErrorCallback) => {
        renewOk = ok;
        renewFail = err ?? (() => undefined);
      });
      const watchPosition = vi.fn((ok: PositionCallback) => {
        onSuccess = ok;
        return 1;
      });
      Object.defineProperty(navigator, "geolocation", {
        value: { watchPosition, clearWatch: vi.fn(), getCurrentPosition },
        configurable: true,
      });
      let permState: PermissionState = "granted";
      const permStatus = {
        get state() {
          return permState;
        },
        onchange: null as ((this: PermissionStatus, ev: Event) => void) | null,
      };
      Object.defineProperty(navigator, "permissions", {
        value: { query: vi.fn().mockResolvedValue(permStatus) },
        configurable: true,
      });
      return {
        getCurrentPosition,
        watch: () => onSuccess,
        renewOk: () => renewOk,
        renewFail: () => renewFail,
        revoke: () => {
          permState = "denied";
          permStatus.onchange?.call(permStatus as unknown as PermissionStatus, new Event("change"));
        },
        grant: () => {
          permState = "granted";
          permStatus.onchange?.call(permStatus as unknown as PermissionStatus, new Event("change"));
        },
      };
    }
    afterEach(() => vi.useRealTimers());

    it("blocks again when a stationary agent's fix expires and renewal fails", async () => {
      vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval", "setTimeout"] });
      const geo = setup();
      render(
        <LocationGate messages={messages}>
          <ProtectedChild />
        </LocationGate>,
      );
      act(() => geo.watch()(position(Date.now())));
      expect(screen.getByTestId("protected-child")).toBeTruthy();

      // Past half the allowed age the gate asks for a new fix on its own.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(130_000);
      });
      expect(geo.getCurrentPosition).toHaveBeenCalledTimes(1);
      act(() => geo.renewFail()({ code: 3 } as GeolocationPositionError));
      expect(screen.getByTestId("protected-child")).toBeTruthy();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(120_000);
      });
      expect(screen.getByTestId("location-gate-status-unavailable")).toBeTruthy();
      expect(getGeoFix()).toBeNull();

      // A later successful renewal opens the gate again.
      act(() => geo.renewFail()({ code: 3 } as GeolocationPositionError));
      const calls = geo.getCurrentPosition.mock.calls.length;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(geo.getCurrentPosition.mock.calls.length).toBeGreaterThan(calls);
      act(() => geo.renewOk()(position(Date.now())));
      expect(screen.getByTestId("protected-child")).toBeTruthy();
      expect(getGeoFix()?.fixAt).toBe(Date.now());
    });

    it("keeps the gate open while renewals succeed and ignores an already stale fix", async () => {
      vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval", "setTimeout"] });
      const geo = setup();
      render(
        <LocationGate messages={messages}>
          <ProtectedChild />
        </LocationGate>,
      );
      act(() => geo.watch()(position(Date.now() - 250_000)));
      expect(screen.queryByTestId("protected-child")).toBeNull();
      act(() => geo.watch()(position(Date.now())));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(130_000);
      });
      act(() => geo.renewOk()(position(Date.now())));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(100_000);
      });
      expect(screen.getByTestId("protected-child")).toBeTruthy();
    });

    it("pauses the watch to renew, because Chrome times out a fresh request beside one", async () => {
      vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval", "setTimeout"] });
      setup();
      const watches = new Set<number>();
      let nextId = 0;
      let renewals = 0;
      Object.defineProperty(navigator, "geolocation", {
        value: {
          watchPosition: (ok: PositionCallback) => {
            watches.add(++nextId);
            if (nextId === 1) ok(position(Date.now()));
            return nextId;
          },
          clearWatch: (id: number) => watches.delete(id),
          getCurrentPosition: (ok: PositionCallback, failed: PositionErrorCallback) => {
            if (watches.size) return failed({ code: 3 } as GeolocationPositionError);
            renewals++;
            ok(position(Date.now()));
          },
        },
        configurable: true,
      });
      render(
        <LocationGate messages={messages}>
          <ProtectedChild />
        </LocationGate>,
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(900_000);
      });
      expect(screen.getByTestId("protected-child")).toBeTruthy();
      expect(renewals).toBeGreaterThan(5);
      expect(watches.size).toBe(1);
    });

    it("renews once before blocking when the computer slept past the allowed age", async () => {
      vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval", "setTimeout"] });
      const geo = setup();
      render(
        <LocationGate messages={messages}>
          <ProtectedChild />
        </LocationGate>,
      );
      act(() => geo.watch()(position(Date.now())));
      const sleep = async () => {
        vi.setSystemTime(Date.now() + 600_000);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(10_000);
        });
      };
      await sleep();
      const child = screen.getByTestId("protected-child");
      expect(getGeoFix()).toBeNull();
      act(() => geo.renewOk()(position(Date.now())));
      expect(screen.getByTestId("protected-child")).toBe(child);
      expect(getGeoFix()?.fixAt).toBe(Date.now());

      // A failed renewal still blocks on the next check.
      await sleep();
      act(() => geo.renewFail()({ code: 3 } as GeolocationPositionError));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(screen.getByTestId("location-gate-status-unavailable")).toBeTruthy();
    });

    it("holds the first request after a sleep until the fix is renewed", async () => {
      vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval", "setTimeout"] });
      const geo = setup();
      const sent: (string | null)[] = [];
      vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
        sent.push((input as Request).headers.get("X-Geo"));
        return Response.json({});
      });
      render(
        <LocationGate messages={messages}>
          <ProtectedChild />
        </LocationGate>,
      );
      act(() => geo.watch()(position(Date.now())));
      const child = screen.getByTestId("protected-child");
      // Focus refreshes run before the gate's own timer does.
      vi.setSystemTime(Date.now() + 600_000);
      const request = () =>
        portalBaseQuery(
          "/portal/home/v1",
          {
            signal: new AbortController().signal,
            extra: { apiUrl: "https://api.example.test", onUnauthorized: () => undefined },
            dispatch: vi.fn(),
            endpoint: "getHome",
            type: "query",
          } as unknown as Parameters<typeof portalBaseQuery>[1],
          {},
        );
      const waiting = Array.from({ length: 5 }, request);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
      });
      expect(sent).toEqual([]);
      expect(geo.getCurrentPosition).toHaveBeenCalledTimes(1);
      const renewedAt = Date.now();
      act(() => geo.renewOk()(position(renewedAt)));
      await act(async () => {
        await Promise.all(waiting);
      });
      expect(sent).toEqual(Array(5).fill(`1,2,10,${renewedAt},precise`));
      expect(screen.getByTestId("protected-child")).toBe(child);
    });

    it("keeps an open form while its tab is hidden and tries again on return", async () => {
      vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval", "setTimeout"] });
      const geo = setup();
      const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      render(
        <LocationGate messages={messages}>
          <ProtectedChild />
        </LocationGate>,
      );
      act(() => geo.watch()(position(Date.now())));
      const child = screen.getByTestId("protected-child");
      for (let minute = 0; minute < 10; minute += 1) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(60_000);
        });
        act(() => geo.renewFail()({ code: 3 } as GeolocationPositionError));
      }
      expect(screen.getByTestId("protected-child")).toBe(child);
      const calls = geo.getCurrentPosition.mock.calls.length;
      visibility.mockReturnValue("visible");
      act(() => void document.dispatchEvent(new Event("visibilitychange")));
      expect(geo.getCurrentPosition).toHaveBeenCalledTimes(calls + 1);
      act(() => geo.renewOk()(position(Date.now())));
      expect(screen.getByTestId("protected-child")).toBe(child);
      expect(getGeoFix()?.fixAt).toBe(Date.now());
    });

    it("restores the fix when the clock is set back during a renewal", async () => {
      vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval", "setTimeout"] });
      const geo = setup();
      render(
        <LocationGate messages={messages}>
          <ProtectedChild />
        </LocationGate>,
      );
      const start = Date.now();
      act(() => geo.watch()(position(start)));
      vi.setSystemTime(start + 600_000);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(getGeoFix()).toBeNull();
      vi.setSystemTime(start + 20_000);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(getGeoFix()?.fixAt).toBe(start);
      expect(screen.getByTestId("protected-child")).toBeTruthy();
    });

    it("blocks when the renewal after a sleep never answers", async () => {
      vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval", "setTimeout"] });
      const geo = setup();
      render(
        <LocationGate messages={messages}>
          <ProtectedChild />
        </LocationGate>,
      );
      act(() => geo.watch()(position(Date.now())));
      vi.setSystemTime(Date.now() + 600_000);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(screen.getByTestId("location-gate-status-unavailable")).toBeTruthy();
    });

    it("recovers after permission is revoked and granted again", async () => {
      const geo = setup();
      render(
        <LocationGate messages={messages}>
          <ProtectedChild />
        </LocationGate>,
      );
      act(() => geo.watch()(position(Date.now())));
      expect(screen.getByTestId("protected-child")).toBeTruthy();
      await waitFor(() => expect(navigator.permissions.query).toHaveBeenCalled());
      act(() => geo.revoke());
      expect(screen.getByTestId("location-gate-status-denied")).toBeTruthy();
      expect(getGeoFix()).toBeNull();
      act(() => geo.grant());
      act(() => geo.watch()(position(Date.now())));
      expect(screen.getByTestId("protected-child")).toBeTruthy();
      expect(getGeoFix()).not.toBeNull();
    });
  });
});
