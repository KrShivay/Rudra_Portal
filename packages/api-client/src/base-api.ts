import {
  createApi,
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
  type FetchBaseQueryMeta,
} from "@reduxjs/toolkit/query/react";
import pkg from "../package.json";

const clientHeader = `portal@${pkg.version}`;

export interface GeoFix {
  latitude: number;
  longitude: number;
  accuracyM: number;
  fixAt: number;
  precision: "precise" | "approximate";
}

let lastUnauthorizedReason: string | undefined;

export function getUnauthorizedReason(): string | undefined {
  return lastUnauthorizedReason;
}

export function clearUnauthorizedReason(): void {
  lastUnauthorizedReason = undefined;
}

let currentGeoFix: GeoFix | null = null;

const geoListeners = new Set<() => void>();

// Set while an outdated fix is being replaced. Requests wait for it instead of failing without X-Geo.
let geoRenewal: { promise: Promise<void>; done: () => void } | undefined;

export function setGeoFix(fix: GeoFix | null, renewing = false): void {
  currentGeoFix = fix;
  if (renewing && !fix) {
    if (!geoRenewal) {
      let done = () => {};
      const promise = new Promise<void>((resolve) => (done = resolve));
      geoRenewal = { promise, done };
    }
  } else {
    geoRenewal?.done();
    geoRenewal = undefined;
  }
  geoListeners.forEach((listener) => listener());
}

// The location gate checks the age of the fix here, so the first request after a sleep cannot
// leave with an outdated one before the gate's timer runs.
let geoCheck: (() => void) | undefined;

export function setGeoCheck(check: (() => void) | undefined): void {
  geoCheck = check;
}

export function subscribeGeoFix(listener: () => void): () => void {
  geoListeners.add(listener);
  return () => void geoListeners.delete(listener);
}

export function getGeoFix(): GeoFix | null {
  return currentGeoFix;
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6 || 0;

export function formatGeoHeader(fix: GeoFix): string {
  return `${round6(fix.latitude)},${round6(fix.longitude)},${Math.max(0, Math.round(fix.accuracyM))},${Math.round(fix.fixAt)},${fix.precision}`;
}

export interface ClientOptions {
  apiUrl: string;
  onUnauthorized: () => void | boolean;
}
export const readResponseHeaders = (response: Response) => ({
  retryAfter: response.headers.get("Retry-After"),
  requestId: response.headers.get("X-Request-ID"),
});
function retryDelay(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  const milliseconds =
    value.trim() && Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(milliseconds) ? Math.max(0, milliseconds) : undefined;
}
function wait(milliseconds: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(false);
      return;
    }
    const abort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve(true);
    }, milliseconds);
    signal.addEventListener("abort", abort, { once: true });
  });
}

const readOnlyPosts = new Set(["lookupRechargeNumber", "getDmtSender", "listDmtBeneficiaries"]);

export const portalBaseQuery: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError,
  Record<never, never>,
  FetchBaseQueryMeta
> = async (args, api, options) => {
  const settings = api.extra as ClientOptions;
  geoCheck?.();
  if (geoRenewal) await geoRenewal.promise;
  const query = fetchBaseQuery({
    baseUrl: settings.apiUrl,
    credentials: "include",
    prepareHeaders(headers) {
      headers.set("X-Request-ID", crypto.randomUUID());
      headers.set("X-Requested-With", "portal");
      headers.set("X-Client", clientHeader);
      const baseLanguage =
        typeof document !== "undefined"
          ? document.documentElement.dataset?.rdBaseLanguage
          : undefined;
      const language =
        baseLanguage === "hi" || baseLanguage === "en"
          ? baseLanguage
          : typeof document !== "undefined" && document.documentElement.lang === "hi"
            ? "hi"
            : "en";
      headers.set("Accept-Language", language);
      const geo = getGeoFix();
      if (geo) headers.set("X-Geo", formatGeoHeader(geo));
      return headers;
    },
  });
  let result = await query(args, api, options);
  const method = typeof args === "string" ? "GET" : (args.method ?? "GET").toUpperCase();
  if (result.error && [429, 503].includes(Number(result.error.status))) {
    const delay = retryDelay(result.meta?.response?.headers.get("Retry-After") ?? null);
    const safeRead =
      method === "GET" ||
      method === "HEAD" ||
      (method === "POST" && api.type === "query" && readOnlyPosts.has(api.endpoint));
    // One safe retry; long delays are left to the caller instead of retrying early.
    if (safeRead && delay !== undefined && delay <= 60_000 && (await wait(delay, api.signal))) {
      result = await query(args, api, options);
    }
  }
  const errorData = result.error && "data" in result.error ? result.error.data : undefined;
  const errorCode =
    typeof errorData === "object" && errorData !== null && "code" in errorData
      ? (errorData as { code?: unknown }).code
      : undefined;
  const errorReason =
    typeof errorData === "object" && errorData !== null && "reason" in errorData
      ? (errorData as { reason?: unknown }).reason
      : undefined;
  const wrongCurrentPassword =
    api.endpoint === "changePassword" && errorCode === "INVALID_CREDENTIALS";
  if (result.error?.status === 401 && !wrongCurrentPassword) {
    lastUnauthorizedReason =
      errorCode === "SESSION_REPLACED" || errorReason === "SESSION_REPLACED"
        ? "SESSION_REPLACED"
        : undefined;
    if (settings.onUnauthorized() !== true) api.dispatch(emptyApi.util.resetApiState());
  } else if (
    !result.error &&
    (api.endpoint === "login" || api.endpoint === "getMe" || api.endpoint === "logout")
  ) {
    lastUnauthorizedReason = undefined;
  }
  return result;
};
export const emptyApi = createApi({
  reducerPath: "bffApi",
  baseQuery: portalBaseQuery,
  endpoints: () => ({}),
});
