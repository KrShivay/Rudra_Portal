import type { onRequestHookHandler } from "fastify";
import { captureGeoSchema } from "../core/contract/capture-context.js";
import { ApplicationError } from "./errors.js";
import { getRequestGeo, runWithRequestGeo, type RequestGeo } from "./request-geo.js";

const coordinate = /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i;
const integer = /^\d+$/;

export function parseGeoHeader(raw: unknown, now = Date.now()) {
  if (typeof raw !== "string" || raw.length > 128) return;
  const [lat = "", lon = "", accuracy = "", epoch = "", precision, mock, ...extra] = raw.split(",");
  if (
    extra.length ||
    (mock !== undefined && mock !== "mock") ||
    !coordinate.test(lat) ||
    !coordinate.test(lon) ||
    !integer.test(accuracy) ||
    !integer.test(epoch) ||
    /\s/.test(raw)
  )
    return;
  const fix = Number(epoch);
  if (!Number.isSafeInteger(fix) || fix > now + 60_000 || fix > 253402300799999) return;
  return captureGeoSchema.safeParse({
    latitude: Number(lat),
    longitude: Number(lon),
    accuracyM: Number(accuracy),
    fixAt: new Date(fix).toISOString(),
    precision,
    mock: mock === "mock",
  }).data;
}

const openRoutes = new Set(["/v1/captcha", "/app/auth/v1/captcha", "/v1/onboarding"]);
const openNamespaces = ["/v1/onboarding/", "/v1/legal/", "/app/legal/"];

export function requiresLocation(method: string, route: string | undefined) {
  if (!route || method === "OPTIONS" || openRoutes.has(route)) return false;
  return (
    (route.startsWith("/v1/") || route.startsWith("/app/")) &&
    !openNamespaces.some((prefix) => route.startsWith(prefix))
  );
}

const moneyOperations = new Set(
  [
    "createDeviceBooking",
    "dispatchDevices",
    "createUpiCollection",
    "createDynamicQr",
    "createPgSession",
    "createPgSettlement",
    "verifyPgImpsBeneficiary",
    "createPgImpsTransfer",
    "createPgIntraTransfer",
    "createPgInterTransfer",
    "createPgTopUp",
    "createPgCreditRequest",
    "initiateCmsDeposition",
    "verifyCmsDeposition",
    "payCms",
    "createNetworkTransfer",
    "createNetworkReversal",
    "payLicPremium",
    "createCreditRequest",
    "editCreditRequest",
    "cancelCreditRequest",
  ].map((operation) => operation.toLowerCase()),
);

function requiresRealLocation(operationId: string | undefined) {
  return moneyOperations.has(operationId?.replace(/^app(?=[A-Z])/, "").toLowerCase() ?? "");
}

function mockLocationError(geo: RequestGeo | undefined) {
  if (geo?.mock)
    return new ApplicationError(
      403,
      "LOCATION_MOCKED",
      "Mock location is not allowed for this transaction.",
      { reason: "REQUEST_LOCATION_MOCK_ON_MONEY_WRITE" },
    );
}

export function assertRealRequestLocation() {
  const error = mockLocationError(getRequestGeo());
  if (error) throw error;
}

export function enforceLocation(maxAgeSeconds: number): onRequestHookHandler {
  return (request, _reply, done) => {
    const route = request.routeOptions.url;
    const now = Date.now();
    let rawGeo: unknown = request.headers["x-geo"];
    // EventSource cannot set custom headers.
    if (rawGeo === undefined && request.method === "GET" && route === "/v1/transactions/events") {
      rawGeo = (request.query as { geo?: unknown } | undefined)?.geo;
    }
    const geo = parseGeoHeader(rawGeo, now);
    if (route && requiresLocation(request.method, route)) {
      if (!geo)
        return done(
          new ApplicationError(428, "LOCATION_REQUIRED", "A device location is required.", {
            reason: "REQUEST_LOCATION_MISSING_OR_INVALID",
          }),
        );
      if (now - Date.parse(geo.fixAt) > maxAgeSeconds * 1000)
        return done(
          new ApplicationError(428, "LOCATION_STALE", "A fresh device location is required.", {
            reason: "REQUEST_LOCATION_FIX_EXPIRED",
          }),
        );
      if (requiresRealLocation(request.routeOptions.schema?.operationId)) {
        const error = mockLocationError(geo);
        if (error) return done(error);
      }
    }
    if (geo) runWithRequestGeo(geo, new Date(now), done);
    else done();
  };
}
