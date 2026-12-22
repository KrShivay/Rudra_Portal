import type { IncomingHttpHeaders } from "node:http";
import { parseGeoHeader } from "../../platform/location.js";
import { z } from "zod";
import {
  captureGeoSchema,
  captureGeocodeSchema,
  type CaptureContext,
} from "../../core/contract/capture-context.js";
import { ApplicationError } from "../../platform/errors.js";
import type { FieldMessage } from "../../platform/messages/index.js";
import { schemaFieldErrors } from "../../platform/validation.js";

const latin = /^[\p{Script_Extensions=Latin}\p{Script=Common}\p{Script=Inherited}]*$/u;
const latinScriptIssue = "Use Latin-script text";
const controls = /\p{Cc}/u;
const androidId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const installId = z.uuid();
const packageName = z
  .string()
  .max(200)
  .regex(/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/);
const versionName = "[A-Za-z0-9][A-Za-z0-9._-]*";
const appVersionPattern = new RegExp(`^${versionName}\\+[0-9]+$`);
const sdkVersion = z
  .string()
  .max(200)
  .regex(new RegExp(`^${versionName}$`));
const appVersion = z.string().max(200).regex(appVersionPattern);
const androidRelease = z
  .string()
  .max(80)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);
const apiLevel = z.number().int().positive();
const networkType = z.enum(["wifi", "cellular", "none", "other"]);
const canEncode = (value: string) => {
  try {
    encodeURIComponent(value);
    return true;
  } catch {
    return false;
  }
};
const contextText = (schema: z.ZodString) =>
  schema.refine(
    (value) => latin.test(value) && !controls.test(value) && canEncode(value),
    latinScriptIssue,
  );
const part = contextText(z.string().min(1).max(200));
const addressLine = contextText(z.string().min(1).max(500));
const carrier = contextText(z.string().max(200));
const maxFixEpochMs = 253402300799999; // Last millisecond in the four-digit ISO year range.
const geoSchema = captureGeoSchema.extend({
  latitude: captureGeoSchema.shape.latitude.refine((value) => Number(value.toFixed(6)) === value),
  longitude: captureGeoSchema.shape.longitude.refine((value) => Number(value.toFixed(6)) === value),
  fixAt: captureGeoSchema.shape.fixAt.refine((value) => {
    const epoch = Date.parse(value);
    return (
      epoch >= 0 && epoch <= maxFixEpochMs && /^\d{4}-.*T\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)
    );
  }),
});
const geocodeText = contextText(z.string().max(500)).nullable();
const geocodeSchema = captureGeocodeSchema.extend({
  line: geocodeText,
  subLocality: geocodeText,
  locality: geocodeText,
  district: geocodeText,
  state: geocodeText,
  pincode: geocodeText,
  country: geocodeText,
});

export const requestContextBodyLimit = 24 * 1024;
export const onboardingContextSchema = z.strictObject({
  device: z.strictObject({ androidId, installId, manufacturer: part, model: part }).optional(),
  app: z.strictObject({ package: packageName, version: appVersion, sdkVersion }).optional(),
  os: z.strictObject({ name: z.literal("android"), release: androidRelease, apiLevel }).optional(),
  network: z.strictObject({ type: networkType, carrier: carrier.nullable() }).optional(),
  geo: geoSchema.nullable().optional(),
  geocode: geocodeSchema.nullable().optional(),
});

const contextHeaders = {
  "x-device-id": {
    maxLength: 64,
    description: "Android ID using ASCII letters, digits, underscores and hyphens",
  },
  "x-install-id": { maxLength: 36, description: "Installation UUID" },
  "x-app": {
    maxLength: 200,
    description: "<package>@<versionName>+<versionCode>;sdk=<sdkVersion>",
  },
  "x-device": {
    maxLength: 200,
    description: "<manufacturer>;<model>, with each part percent-encoded",
  },
  "x-os": { maxLength: 200, description: "android;<release>;<apiLevel>" },
  "x-network": {
    maxLength: 2409,
    description: "<wifi|cellular|none|other>;<percent-encoded carrier or empty>",
  },
  "x-geo": {
    maxLength: 100,
    description: "<lat>;<lon>;<accuracyM>;<fixEpochMs>;<0|1>;<precise|approximate>",
  },
  "x-geo-address": {
    maxLength: 6000,
    description: "Percent-encoded formatted address, up to 500 characters after decoding",
  },
};
type ContextHeader = keyof typeof contextHeaders;
export const onboardingContextHeaders = Object.keys(contextHeaders);

export const onboardingContextHeaderParameters = Object.entries(contextHeaders).map(
  ([name, { maxLength, description }]) => ({
    name,
    in: "header" as const,
    required: false,
    description,
    schema: { type: "string" as const, maxLength },
  }),
);

export const mockLocationBlocked = "MOCK_LOCATION_BLOCKED";
type Context = z.infer<typeof onboardingContextSchema>;
type Geo = NonNullable<Context["geo"]>;
type Geocode = NonNullable<Context["geocode"]>;

function invalid(
  reason: string,
  field: string,
  fieldMessage: FieldMessage = "FIELD_DEVICE_CONTEXT",
) {
  return new ApplicationError(
    422,
    "VALIDATION_ERROR",
    "The request does not match the expected schema.",
    { reason, fieldErrors: { [field]: fieldMessage } },
  );
}

function read<T>(result: z.ZodSafeParseResult<T>, field: string): T {
  if (result.success) return result.data;
  throw new ApplicationError(
    422,
    "VALIDATION_ERROR",
    "The request does not match the expected schema.",
    {
      reason: "ONBOARDING_DEVICE_CONTEXT_SCHEMA_INVALID",
      fieldErrorCodes: schemaFieldErrors(
        result.error.issues.map((issue) => ({
          ...issue,
          path: [field, ...issue.path],
          ...(issue.message === latinScriptIssue && { message: "FIELD_LATIN_SCRIPT" }),
        })),
      ),
    },
  );
}

function header(headers: IncomingHttpHeaders, name: ContextHeader) {
  const value = headers[name];
  if (value === undefined) return undefined;
  if (
    typeof value !== "string" ||
    !value ||
    value.length > contextHeaders[name].maxLength ||
    controls.test(value)
  )
    throw invalid("ONBOARDING_DEVICE_CONTEXT_HEADER_INVALID", name);
  return value;
}

function decode(value: string, name: ContextHeader) {
  // URI component characters may appear literally. Delimiters and other bytes must be escaped.
  if (!/^(?:[A-Za-z0-9_.!~*\x27()-]|%[0-9A-Fa-f]{2})*$/.test(value))
    throw invalid("ONBOARDING_DEVICE_CONTEXT_ENCODING_INVALID", name);
  try {
    return decodeURIComponent(value);
  } catch {
    throw invalid("ONBOARDING_DEVICE_CONTEXT_DECODE_FAILED", name);
  }
}

const textFields = z
  .unknown()
  .refine((value) => typeof value !== "string" || latin.test(value), latinScriptIssue)
  .optional();
const englishBody = z
  .object({
    name: textFields,
    holderName: textFields,
    data: z
      .object({
        name: textFields,
        line1: textFields,
        line2: textFields,
        state: textFields,
        district: textFields,
        tehsil: textFields,
        education: textFields,
        maritalStatus: textFields,
        religion: textFields,
        category: textFields,
      })
      .optional(),
  })
  .passthrough();

export function validateOnboardingText(body: object) {
  read(englishBody.safeParse(body), "body");
}

export type RequestDeviceContext = {
  androidId?: string;
  installId?: string;
  app?: string;
  appVersion?: string;
  manufacturer?: string;
  model?: string;
  os?: string;
  networkType?: z.infer<typeof networkType>;
  carrier?: string | null;
  geo?: Geo | null;
  geocode?: Geocode | null;
};

export function parseContextHeaders(headers: IncomingHttpHeaders): RequestDeviceContext {
  const context: RequestDeviceContext = {};
  const deviceId = header(headers, "x-device-id");
  const installation = header(headers, "x-install-id");
  const app = header(headers, "x-app");
  const device = header(headers, "x-device");
  const os = header(headers, "x-os");
  const network = header(headers, "x-network");
  const geo = header(headers, "x-geo");
  const address = header(headers, "x-geo-address");
  if (deviceId !== undefined)
    context.androidId = read(androidId.safeParse(deviceId), "x-device-id");
  if (installation !== undefined)
    context.installId = read(installId.safeParse(installation), "x-install-id").toLowerCase();
  if (app !== undefined) {
    const match = /^([^@]+)@([^;]+);sdk=([^;]+)$/.exec(app);
    if (
      !match ||
      !packageName.safeParse(match[1]).success ||
      !appVersion.safeParse(match[2]).success ||
      !sdkVersion.safeParse(match[3]).success
    )
      throw invalid("ONBOARDING_APP_HEADER_INVALID", "x-app");
    context.app = app;
    context.appVersion = match[2]!;
  }
  if (device !== undefined) {
    const parts = device.split(";");
    if (parts.length !== 2) throw invalid("ONBOARDING_DEVICE_HEADER_INVALID", "x-device");
    context.manufacturer = read(part.safeParse(decode(parts[0]!, "x-device")), "x-device");
    context.model = read(part.safeParse(decode(parts[1]!, "x-device")), "x-device");
  }
  if (os !== undefined) {
    const [name, release, level, extra] = os.split(";");
    if (
      name !== "android" ||
      !androidRelease.safeParse(release).success ||
      !/^[1-9]\d*$/.test(level ?? "") ||
      !apiLevel.safeParse(Number(level)).success ||
      extra !== undefined
    )
      throw invalid("ONBOARDING_OS_HEADER_INVALID", "x-os");
    context.os = os;
  }
  if (network !== undefined) {
    const [type, encodedCarrier, extra] = network.split(";");
    if (encodedCarrier === undefined || extra !== undefined)
      throw invalid("ONBOARDING_NETWORK_HEADER_INVALID", "x-network");
    context.networkType = read(networkType.safeParse(type), "x-network");
    context.carrier =
      read(carrier.safeParse(decode(encodedCarrier, "x-network")), "x-network") || null;
  }
  if (geo?.includes(",")) {
    context.geo = parseGeoHeader(geo);
    if (!context.geo) throw invalid("ONBOARDING_REQUEST_GEO_HEADER_INVALID", "x-geo");
  } else if (geo !== undefined) {
    const match =
      /^(-?\d{1,3}(?:\.\d{1,6})?);(-?\d{1,3}(?:\.\d{1,6})?);(\d+);(\d+);([01]);(precise|approximate)$/.exec(
        geo,
      );
    if (!match || Number(match[4]) > maxFixEpochMs)
      throw invalid("ONBOARDING_GEO_HEADER_INVALID", "x-geo");
    context.geo = read(
      geoSchema.safeParse({
        latitude: Number(match[1]),
        longitude: Number(match[2]),
        accuracyM: Number(match[3]),
        fixAt: new Date(Number(match[4])).toISOString(),
        mock: match[5] === "1",
        precision: match[6],
      }),
      "x-geo",
    );
  }
  if (address !== undefined) {
    const line = read(addressLine.safeParse(decode(address, "x-geo-address")), "x-geo-address");
    context.geocode = {
      line,
      subLocality: null,
      locality: null,
      district: null,
      state: null,
      pincode: null,
      country: null,
    };
  }
  return context;
}

function agree(field: string, fromHeader: unknown, fromBody: unknown) {
  if (fromHeader !== undefined && fromBody !== undefined && fromHeader !== fromBody)
    throw invalid(
      "ONBOARDING_DEVICE_CONTEXT_VALUES_DISAGREE",
      `context.${field}`,
      "FIELD_DEVICE_CONTEXT_MISMATCH",
    );
}

export function mergeOnboardingContext(
  headers: RequestDeviceContext,
  value: unknown,
): RequestDeviceContext {
  if (value === undefined) return headers;
  const { device, app, os, network, geo, geocode } = read(
    onboardingContextSchema.safeParse(value),
    "context",
  );
  const install = device?.installId.toLowerCase();
  agree("device.androidId", headers.androidId, device?.androidId);
  agree("device.installId", headers.installId, install);
  if (headers.geo && geo === null)
    throw invalid(
      "ONBOARDING_GEO_HEADER_BODY_CONFLICT",
      "context.geo",
      "FIELD_DEVICE_CONTEXT_MISMATCH",
    );
  for (const key of ["latitude", "longitude", "mock", "precision"] as const)
    agree(`geo.${key}`, headers.geo?.[key], geo?.[key]);

  const appHeader = app && `${app.package}@${app.version};sdk=${app.sdkVersion}`;
  if (appHeader && appHeader.length > 200)
    throw invalid("ONBOARDING_APP_CONTEXT_TOO_LONG", "context.app");
  return {
    ...headers,
    ...(device && { ...device, installId: install! }),
    ...(app && { app: appHeader!, appVersion: app.version }),
    ...(os && { os: `android;${os.release};${os.apiLevel}` }),
    ...(network && { networkType: network.type, carrier: network.carrier || null }),
    geo: geo ?? headers.geo ?? null,
    geocode: geocode ?? headers.geocode ?? null,
  };
}

export function toCaptureContext(context: RequestDeviceContext, serverIp: string): CaptureContext {
  return {
    device: {
      manufacturer: context.manufacturer ?? null,
      model: context.model ?? null,
      os: context.os ?? null,
      appVersion: context.appVersion ?? null,
      installId: context.installId ?? null,
    },
    geo: context.geo ?? null,
    geocode: context.geocode ?? null,
    serverIp,
  };
}
