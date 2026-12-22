import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getGeoFix, setGeoFix } from "@rd/api-client";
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
