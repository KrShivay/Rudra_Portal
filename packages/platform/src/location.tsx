import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from "react";
import { setGeoCheck, setGeoFix, type GeoFix } from "@rd/api-client";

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
    let renewalFailed = false;
    let staleTicks = 0;
    let lastTick = Date.now();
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
      renewalFailed = false;
      staleTicks = 0;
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
    const startWatch = () => {
      if (!active) return; // The next effect owns the watch now.
      clear();
      watchId.current = navigator.geolocation.watchPosition(accept, onError, {
        enableHighAccuracy: false,
        maximumAge: 30_000,
        timeout: 15_000,
      });
    };
    // Block again when renewal keeps failing, so requests do not run into LOCATION_STALE.
    const tick = () => {
      if (!active) return;
      const now = Date.now();
      const age = lastFix ? now - lastFix.fixAt : Infinity;
      const hidden = document.visibilityState === "hidden";
      // A failure from before a sleep, or from a hidden tab, says nothing about now.
      if (now - lastTick > 3 * LOCATION_CHECK_EVERY_MS) renewalFailed = false;
      lastTick = now;
      if (lastFix && age >= LOCATION_MAX_FIX_AGE_MS) {
        // After the computer sleeps the fix is old before any renewal ran. Try once before blocking,
        // so an open form survives; requests wait meanwhile instead of sending the old fix.
        // A hidden tab keeps waiting: browsers may not locate it, and nobody could act on the gate.
        if (!hidden && (renewalFailed || ++staleTicks > 2)) expire();
        else {
          staleTicks ||= 1;
          setGeoFix(null, true);
        }
      } else if (lastFix && staleTicks > 0) {
        // The clock was corrected and the fix is current after all: release waiting requests.
        staleTicks = 0;
        setGeoFix(lastFix);
      }
      // Keep trying while blocked by expiry so a stationary agent recovers without a click.
      if ((age >= LOCATION_RENEW_AFTER_MS || expired) && !renewing && (lastFix || expired)) {
        renewing = true;
        // While a watch runs, Chrome answers a fresh request only when the position next changes,
        // so on a computer that stays put it times out. Pause the watch and start it again after.
        clear();
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            renewing = false;
            renewalFailed = true;
            accept(pos);
            startWatch();
          },
          (err) => {
            renewing = false;
            renewalFailed = !hidden;
            onError(err);
            startWatch();
          },
          { enableHighAccuracy: false, maximumAge: 0, timeout: 15_000 },
        );
      }
    };
    const timer = setInterval(tick, LOCATION_CHECK_EVERY_MS);
    const onVisible = () => {
      if (document.visibilityState !== "visible" || staleTicks === 0) return;
      staleTicks = 0;
      renewalFailed = false;
      tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    setGeoCheck(() => {
      if (lastFix && staleTicks === 0 && Date.now() - lastFix.fixAt >= LOCATION_MAX_FIX_AGE_MS)
        tick();
    });
    const watch = () => {
      if (!active) return;
      setState((p) => (p.status === "granted" ? p : { status: "asking", fix: null }));
      startWatch();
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
      if (staleTicks > 0) setGeoFix(null); // Release waiting requests.
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      setGeoCheck(undefined);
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
