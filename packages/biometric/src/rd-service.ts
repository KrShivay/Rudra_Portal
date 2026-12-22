import {
  parseDeviceInfoXml,
  parsePidDataXml,
  parseRdServiceXml,
  type CaptureResult,
  type DetectedBiometricDevice,
  type DiscoveryResult,
  type ParsedDeviceInfo,
} from "./pid-xml";
import { BIOMETRIC_DEVICES, type PidOptions, type RdScheme } from "./registry";

export type {
  CaptureError,
  CaptureResult,
  DetectedBiometricDevice,
  DiscoveryResult,
  ParsedDeviceInfo,
} from "./pid-xml";

export type CaptureOptions = PidOptions & { minQuality?: number };

export type DiscoverOptions = {
  signal?: AbortSignal;
  schemes?: readonly RdScheme[];
};

export type DeviceInfoResult =
  | { ok: true; deviceInfo: ParsedDeviceInfo }
  | { ok: false; code: "DEVICE_NOT_FOUND" | "CAPTURE_FAILED" };

const FIRST_PORT = 11100;
const LAST_PORT = 11120;
const PROBE_TIMEOUT_MS = 500;
const CAPTURE_RESPONSE_GRACE_MS = 1000;
const DEFAULT_MIN_QUALITY = 40;
let lastGoodDevice: { port: number; protocol: RdScheme } | undefined;

function cancellationError() {
  return new DOMException("RD service request cancelled.", "AbortError");
}

async function request(
  port: number,
  path: string,
  init: RequestInit,
  timeoutMs: number,
  signal?: AbortSignal,
  protocol: RdScheme = "http",
): Promise<string> {
  if (signal?.aborted) throw cancellationError();
  const controller = new AbortController();
  const cancel = () => controller.abort(cancellationError());
  signal?.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(
    () => controller.abort(new DOMException("RD service request timed out.", "TimeoutError")),
    timeoutMs,
  );
  const cancelled = new Promise<never>((_, reject) => {
    controller.signal.addEventListener("abort", () => reject(controller.signal.reason), {
      once: true,
    });
  });
  try {
    const response = fetch(`${protocol}://127.0.0.1:${port}${path}`, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
    }).then((result) => {
      if (controller.signal.aborted) throw controller.signal.reason;
      if (!result.ok) throw new Error("RD service request failed.");
      return result.text();
    });
    return await Promise.race([cancelled, response]);
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
  }
}

async function probe(
  port: number,
  schemes: readonly RdScheme[],
  signal?: AbortSignal,
): Promise<DiscoveryResult> {
  let sawNotReady = false;
  for (const protocol of schemes) {
    try {
      const xml = await request(
        port,
        "/",
        { method: "RDSERVICE" },
        PROBE_TIMEOUT_MS,
        signal,
        protocol,
      );
      const parsed = parseRdServiceXml(xml);
      if (parsed?.deviceId) {
        if (parsed.status !== "READY") {
          sawNotReady = true;
          continue;
        }
        const device: DetectedBiometricDevice = {
          id: parsed.deviceId,
          name: BIOMETRIC_DEVICES[parsed.deviceId].name,
          port,
          ...(protocol !== "http" ? { protocol } : {}),
        };
        return { ok: true, device };
      }
    } catch {
      if (signal?.aborted) throw cancellationError();
    }
  }
  return sawNotReady
    ? { ok: false, code: "RD_NOT_READY" }
    : { ok: false, code: "DEVICE_NOT_FOUND" };
}

/** Revalidate the cached port, otherwise choose the lowest ready port in the range. */
export async function discoverBiometricDevice(
  signalOrOptions?: AbortSignal | DiscoverOptions,
): Promise<DiscoveryResult> {
  const signal =
    signalOrOptions && "aborted" in signalOrOptions ? signalOrOptions : signalOrOptions?.signal;
  const schemes: readonly RdScheme[] =
    signalOrOptions && !("aborted" in signalOrOptions) && signalOrOptions.schemes?.length
      ? signalOrOptions.schemes
      : ["http"];

  const cached = lastGoodDevice;
  const preferred =
    cached === undefined ? undefined : await probe(cached.port, [cached.protocol], signal);
  if (signal?.aborted) throw cancellationError();
  if (preferred?.ok) return preferred;
  if (lastGoodDevice?.port === cached?.port && lastGoodDevice?.protocol === cached?.protocol) {
    lastGoodDevice = undefined;
  }

  const ports = Array.from(
    { length: LAST_PORT - FIRST_PORT + 1 },
    (_, index) => FIRST_PORT + index,
  );
  const results = await Promise.all(
    ports.filter((port) => port !== cached?.port).map((port) => probe(port, schemes, signal)),
  );
  if (signal?.aborted) throw cancellationError();
  const ready = results.find((result) => result.ok);
  if (ready) {
    lastGoodDevice = { port: ready.device.port, protocol: ready.device.protocol ?? "http" };
    return ready;
  }
  const notReady = results.some((result) => !result.ok && result.code === "RD_NOT_READY");
  return {
    ok: false,
    code: notReady || preferred?.code === "RD_NOT_READY" ? "RD_NOT_READY" : "DEVICE_NOT_FOUND",
  };
}

export async function fetchDeviceInfo(
  device: DetectedBiometricDevice | undefined,
  signal?: AbortSignal,
): Promise<DeviceInfoResult> {
  if (signal?.aborted) throw cancellationError();
  if (
    !device ||
    !Number.isInteger(device.port) ||
    device.port < FIRST_PORT ||
    device.port > LAST_PORT
  ) {
    return { ok: false, code: "DEVICE_NOT_FOUND" };
  }
  try {
    const entry = BIOMETRIC_DEVICES[device.id];
    const xml = await request(
      device.port,
      entry.infoPath,
      { method: "DEVICEINFO" },
      PROBE_TIMEOUT_MS,
      signal,
      device.protocol ?? "http",
    );
    const parsed = parseDeviceInfoXml(xml);
    return parsed ? { ok: true, deviceInfo: parsed } : { ok: false, code: "CAPTURE_FAILED" };
  } catch {
    if (signal?.aborted) throw cancellationError();
    return { ok: false, code: "CAPTURE_FAILED" };
  }
}

export async function captureBiometric(
  device: DetectedBiometricDevice | undefined,
  options: CaptureOptions,
  signal?: AbortSignal,
): Promise<CaptureResult> {
  if (signal?.aborted) throw cancellationError();
  if (
    !device ||
    !Number.isInteger(device.port) ||
    device.port < FIRST_PORT ||
    device.port > LAST_PORT
  ) {
    return { ok: false, code: "DEVICE_NOT_FOUND" };
  }
  const { timeoutMs, minQuality = DEFAULT_MIN_QUALITY } = options;
  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs <= 0 ||
    timeoutMs > 2_147_483_647 - CAPTURE_RESPONSE_GRACE_MS ||
    !Number.isFinite(minQuality) ||
    minQuality < 0 ||
    minQuality > 100
  ) {
    return { ok: false, code: "CAPTURE_FAILED" };
  }

  try {
    const entry = BIOMETRIC_DEVICES[device.id];
    const xml = await request(
      device.port,
      entry.capturePath,
      {
        method: "CAPTURE",
        headers: { "Content-Type": "text/xml; charset=utf-8" },
        body: entry.buildPidOptions(options),
      },
      timeoutMs + CAPTURE_RESPONSE_GRACE_MS,
      signal,
      device.protocol ?? "http",
    );
    if (signal?.aborted) throw cancellationError();
    return parsePidDataXml(xml, device, minQuality);
  } catch (error) {
    if (signal?.aborted) throw cancellationError();
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return { ok: false, code: "CAPTURE_TIMEOUT" };
    }
    return { ok: false, code: "CAPTURE_FAILED" };
  }
}
