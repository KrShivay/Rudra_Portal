import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import { setGeoFix, type GeoFix } from "@rd/api-client";

export type LocationStatus = "asking" | "granted" | "denied" | "unavailable" | "insecure";
export type LocationBrowser = "chromium" | "safari" | "firefox" | "other";

export interface LocationGateMessages {
  title: string;
  reason: string;
  status: Record<Exclude<LocationStatus, "granted">, string>;
  stepsHeading: string;
  steps: Record<LocationBrowser, string>;
  retry: string;
}

export interface GeoState {
  status: LocationStatus;
  fix: GeoFix | null;
  retry: () => void;
}

// BFF LOCATION_MAX_AGE_SECONDS is 300; stop trusting a fix one minute earlier and renew halfway.
const LOCATION_MAX_FIX_AGE_MS = 240_000;
const LOCATION_RENEW_AFTER_MS = 120_000;
const LOCATION_CHECK_EVERY_MS = 10_000;

const LocationContext = createContext<GeoState | null>(null);

export function detectLocationBrowser(
  ua: string = typeof navigator !== "undefined" ? navigator.userAgent : "",
): LocationBrowser {
  if (/Firefox\//i.test(ua)) return "firefox";
  if (/Safari\//i.test(ua) && !/Chrom(e|ium)|Edg\//i.test(ua)) return "safari";
  return /Chrom(e|ium)|Edg\//i.test(ua) ? "chromium" : "other";
}

const blockedInitial = (): LocationStatus | null =>
  typeof window !== "undefined" && window.isSecureContext === false
    ? "insecure"
    : typeof navigator === "undefined" || !navigator.geolocation
      ? "unavailable"
      : null;

export function useGeo(): GeoState {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error("useGeo must be used within LocationGate");
  return ctx;
}

export function LocationGate({
  messages,
  children,
}: PropsWithChildren<{ messages: LocationGateMessages }>) {
  const [state, setState] = useState<{ status: LocationStatus; fix: GeoFix | null }>(() => ({
    status: blockedInitial() ?? "asking",
    fix: null,
  }));
  const [epoch, setEpoch] = useState(0);
  const watchId = useRef<number | null>(null);
  const retry = useCallback(() => setEpoch((n) => n + 1), []);

  useEffect(() => {
    const blocked = blockedInitial();
    if (blocked) {
      setGeoFix(null);
      setState({ status: blocked, fix: null });
      return;
    }
    let active = true;
    let lastFix: GeoFix | null = null;
    let renewing = false;
    let expired = false;
    let perm: PermissionStatus | undefined;
    const clear = () => {
      if (watchId.current !== null) {
        navigator.geolocation.clearWatch(watchId.current);
        watchId.current = null;
      }
    };
    const deny = () => {
      lastFix = null;
      expired = false;
      setGeoFix(null);
      setState({ status: "denied", fix: null });
    };
    const accept = (pos: GeolocationPosition) => {
      if (!active) return;
      const fix: GeoFix = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracyM: Math.max(0, Math.round(pos.coords.accuracy)),
        fixAt: Math.round(pos.timestamp || Date.now()),
        precision: pos.coords.accuracy <= 100 ? "precise" : "approximate",
      };
      // A cached fix the BFF would refuse is not a fix.
      if (Date.now() - fix.fixAt >= LOCATION_MAX_FIX_AGE_MS) return;
      lastFix = fix;
      expired = false;
      setGeoFix(fix);
      setState({ status: "granted", fix });
    };
    const onError = (err: GeolocationPositionError) => {
      if (!active) return;
      if (err.code === 1) deny();
      else if (!lastFix) setState({ status: "unavailable", fix: null });
    };
    const expire = () => {
      lastFix = null;
      expired = true;
      setGeoFix(null);
      setState({ status: "unavailable", fix: null });
    };
    // Block again when renewal keeps failing, so requests do not run into LOCATION_STALE.
    const tick = () => {
      if (!active) return;
      const age = lastFix ? Date.now() - lastFix.fixAt : Infinity;
      if (lastFix && age >= LOCATION_MAX_FIX_AGE_MS) expire();
      // Keep trying while blocked by expiry so a stationary agent recovers without a click.
      if ((age >= LOCATION_RENEW_AFTER_MS || expired) && !renewing && (lastFix || expired)) {
        renewing = true;
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            renewing = false;
            accept(pos);
          },
          (err) => {
            renewing = false;
            onError(err);
          },
          { enableHighAccuracy: false, maximumAge: 0, timeout: 15_000 },
        );
      }
    };
    const timer = setInterval(tick, LOCATION_CHECK_EVERY_MS);
    const watch = () => {
      clear();
      if (!active) return;
      setState((p) => (p.status === "granted" ? p : { status: "asking", fix: null }));
      watchId.current = navigator.geolocation.watchPosition(accept, onError, {
        enableHighAccuracy: false,
        maximumAge: 30_000,
        timeout: 15_000,
      });
    };
    watch();
    void navigator.permissions
      ?.query({ name: "geolocation" as PermissionName })
      .then((s) => {
        if (!active) return;
        perm = s;
        if (s.state === "denied") deny();
        s.onchange = () => {
          if (!active) return;
          if (s.state === "denied") deny();
          else if (s.state === "granted") watch();
        };
      })
      .catch(() => undefined);
    return () => {
      active = false;
      clearInterval(timer);
      clear();
      if (perm) perm.onchange = null;
    };
  }, [epoch]);

  return (
    <LocationContext.Provider value={{ ...state, retry }}>
      {state.status === "granted" ? (
        children
      ) : (
        <div
          data-testid="location-gate"
          style={{
            maxWidth: 460,
            margin: "48px auto",
            padding: 24,
            fontFamily: "var(--rd-font-body)",
          }}
        >
          <h1>{messages.title}</h1>
          <p role="alert" data-testid={`location-gate-status-${state.status}`}>
            {messages.status[state.status]}
          </p>
          <p>{messages.reason}</p>
          <div data-testid="location-gate-steps">
            <h2>{messages.stepsHeading}</h2>
            <p>{messages.steps[detectLocationBrowser()]}</p>
          </div>
          <button type="button" data-testid="location-gate-retry" onClick={retry}>
            {messages.retry}
          </button>
        </div>
      )}
    </LocationContext.Provider>
  );
}
