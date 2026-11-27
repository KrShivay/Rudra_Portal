import {
  BIOMETRIC_DEVICES,
  matchBiometricDevice,
  type BiometricDeviceId,
  type PidOptions,
} from "./registry";

type DeviceNotFound = { ok: false; code: "DEVICE_NOT_FOUND" };
type RdNotReady = { ok: false; code: "RD_NOT_READY" };

export type DetectedBiometricDevice = {
  id: BiometricDeviceId;
  name: string;
  port: number;
};

export type DiscoveryResult =
  { ok: true; device: DetectedBiometricDevice } | DeviceNotFound | RdNotReady;

export type CaptureError =
  | DeviceNotFound
  | RdNotReady
  | { ok: false; code: "CAPTURE_TIMEOUT" }
  | { ok: false; code: "CAPTURE_FAILED"; errCode?: string; errInfo?: string }
  | { ok: false; code: "POOR_QUALITY"; qScore: number };

export type CaptureResult =
  | {
      ok: true;
      pidData: string;
      qScore: number | null;
      device: DetectedBiometricDevice & { dpId: string; rdsId: string; mi: string; dc: string };
    }
  | CaptureError;

export type CaptureOptions = PidOptions & { minQuality?: number };

const FIRST_PORT = 11100;
const LAST_PORT = 11120;
const PROBE_TIMEOUT_MS = 500;
const CAPTURE_RESPONSE_GRACE_MS = 1000;
const DEFAULT_MIN_QUALITY = 40;
let lastGoodPort: number | undefined;

function cancellationError() {
  return new DOMException("RD service request cancelled.", "AbortError");
}

async function request(
  port: number,
  path: string,
  init: RequestInit,
  timeoutMs: number,
  signal?: AbortSignal,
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
    const response = fetch(`http://127.0.0.1:${port}${path}`, {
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

function xmlRoot(xml: string, rootName: string): Element | undefined {
  const document = new DOMParser().parseFromString(xml, "application/xml");
  const root = document.documentElement;
  if (document.doctype || root?.localName !== rootName || document.querySelector("parsererror")) {
    return undefined;
  }
  return root;
}

async function probe(port: number, signal?: AbortSignal): Promise<DiscoveryResult> {
  try {
    const xml = await request(port, "/", { method: "RDSERVICE" }, PROBE_TIMEOUT_MS, signal);
    const root = xmlRoot(xml, "RDService");
    const status = root?.getAttribute("status")?.trim().toUpperCase();
    const id = matchBiometricDevice(root?.getAttribute("info") ?? "");
    if (id && status) {
      if (status !== "READY") return { ok: false, code: "RD_NOT_READY" };
      return { ok: true, device: { id, name: BIOMETRIC_DEVICES[id].name, port } };
    }
  } catch {
    if (signal?.aborted) throw cancellationError();
  }
  return { ok: false, code: "DEVICE_NOT_FOUND" };
}

/** Revalidate the cached port, otherwise choose the lowest ready port in the range. */
export async function discoverBiometricDevice(signal?: AbortSignal): Promise<DiscoveryResult> {
  const cached = lastGoodPort;
  const preferred = cached === undefined ? undefined : await probe(cached, signal);
  if (signal?.aborted) throw cancellationError();
  if (preferred?.ok) return preferred;
  if (lastGoodPort === cached) lastGoodPort = undefined;

  const ports = Array.from(
    { length: LAST_PORT - FIRST_PORT + 1 },
    (_, index) => FIRST_PORT + index,
  );
  const results = await Promise.all(
    ports.filter((port) => port !== cached).map((port) => probe(port, signal)),
  );
  if (signal?.aborted) throw cancellationError();
  const ready = results.find((result) => result.ok);
  if (ready) {
    lastGoodPort = ready.device.port;
    return ready;
  }
  const notReady = results.some((result) => !result.ok && result.code === "RD_NOT_READY");
  return {
    ok: false,
    code: notReady || preferred?.code === "RD_NOT_READY" ? "RD_NOT_READY" : "DEVICE_NOT_FOUND",
  };
}

function parseCapture(
  pidData: string,
  detected: DetectedBiometricDevice,
  minQuality: number,
): CaptureResult {
  const root = xmlRoot(pidData, "PidData");
  const children = Array.from(root?.children ?? []);
  const resp = children.find((element) => element.localName === "Resp");
  const errCode = resp?.getAttribute("errCode")?.trim();
  if (!resp || !errCode || !/^\d{1,5}$/.test(errCode)) {
    return { ok: false, code: "CAPTURE_FAILED" };
  }
  if (errCode === "700") return { ok: false, code: "CAPTURE_TIMEOUT" };
  if (["710", "720", "740"].includes(errCode)) return { ok: false, code: "RD_NOT_READY" };
  if (errCode !== "0") {
    const diagnostic = resp.getAttribute("errInfo");
    // Some services echo response content in vendor diagnostics.
    const echoesPid = children.some((element) => {
      if (!["Data", "Skey", "Hmac"].includes(element.localName)) return false;
      const payload = element.textContent?.trim();
      return payload && diagnostic?.includes(payload);
    });
    const errInfo =
      diagnostic && !echoesPid && /^[^<>\r\n]{1,160}$/.test(diagnostic) ? diagnostic : undefined;
    return { ok: false, code: "CAPTURE_FAILED", errCode, errInfo };
  }

  const score = resp.getAttribute("qScore")?.trim();
  if (score && !/^(?:\d{1,2}|100)$/.test(score)) return { ok: false, code: "CAPTURE_FAILED" };
  const qScore = score ? Number(score) : null;
  if (qScore !== null && qScore < minQuality) return { ok: false, code: "POOR_QUALITY", qScore };

  const info = children.find((element) => element.localName === "DeviceInfo");
  const dpId = info?.getAttribute("dpId");
  const rdsId = info?.getAttribute("rdsId");
  const mi = info?.getAttribute("mi");
  const dc = info?.getAttribute("dc");
  if (!dpId || !rdsId || !mi || !dc) return { ok: false, code: "CAPTURE_FAILED" };
  return { ok: true, pidData, qScore, device: { ...detected, dpId, rdsId, mi, dc } };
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
    );
    if (signal?.aborted) throw cancellationError();
    return parseCapture(xml, device, minQuality);
  } catch (error) {
    if (signal?.aborted) throw cancellationError();
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return { ok: false, code: "CAPTURE_TIMEOUT" };
    }
    return { ok: false, code: "CAPTURE_FAILED" };
  }
}
