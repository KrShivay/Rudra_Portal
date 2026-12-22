import { matchBiometricDevice, type BiometricDeviceId } from "./registry";

type DeviceNotFound = { ok: false; code: "DEVICE_NOT_FOUND" };
type RdNotReady = { ok: false; code: "RD_NOT_READY" };

export type DetectedBiometricDevice = {
  id: BiometricDeviceId;
  name: string;
  port: number;
  protocol?: "http" | "https";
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

export type ParsedRdServiceInfo = {
  status: string;
  info: string;
  deviceId?: BiometricDeviceId;
};

export type ParsedDeviceInfo = {
  dpId: string;
  rdsId: string;
  rdsVer: string | null;
  mi: string;
  mc: string | null;
  dc: string;
};

export type PidInspection = {
  qScore: number | null;
  nmPoints: number | null;
  fCount: number | null;
  hasSkey: boolean;
  hasHmac: boolean;
  hasData: boolean;
  device: ParsedDeviceInfo;
};

function xmlRoot(xml: string, rootName: string): Element | undefined {
  if (!xml.trim()) return undefined;
  const document = new DOMParser().parseFromString(xml, "application/xml");
  const root = document.documentElement;
  if (document.doctype || root?.localName !== rootName || document.querySelector("parsererror")) {
    return undefined;
  }
  return root;
}

export function parseRdServiceXml(xml: string): ParsedRdServiceInfo | undefined {
  const root = xmlRoot(xml, "RDService");
  const status = root?.getAttribute("status")?.trim().toUpperCase();
  if (!root || !status) return undefined;
  const info = root.getAttribute("info") ?? "";
  return { status, info, deviceId: matchBiometricDevice(info) };
}

export function parseDeviceInfoXml(xml: string): ParsedDeviceInfo | undefined {
  const root = xmlRoot(xml, "DeviceInfo");
  if (!root) return undefined;
  const dpId = root.getAttribute("dpId");
  const rdsId = root.getAttribute("rdsId");
  const mi = root.getAttribute("mi");
  const dc = root.getAttribute("dc");
  if (!dpId || !rdsId || !mi || !dc) return undefined;
  return {
    dpId,
    rdsId,
    rdsVer: root.getAttribute("rdsVer"),
    mi,
    mc: root.getAttribute("mc"),
    dc,
  };
}

function parseOptionalInt(value: string | null): number | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return null;
  return Number(trimmed);
}

export function parsePidDataXml(
  pidData: string,
  detected: DetectedBiometricDevice,
  minQuality: number,
): CaptureResult {
  const root = xmlRoot(pidData, "PidData");
  const children = Array.from(root?.children ?? []);
  const resps = children.filter((element) => element.localName === "Resp");
  if (resps.length !== 1) return { ok: false, code: "CAPTURE_FAILED" };
  const resp = resps[0];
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

export function inspectPidDataXml(pidData: string): PidInspection | undefined {
  const root = xmlRoot(pidData, "PidData");
  if (!root) return undefined;
  const children = Array.from(root.children);
  const resps = children.filter((element) => element.localName === "Resp");
  if (resps.length !== 1) return undefined;
  const resp = resps[0];
  const errCode = resp.getAttribute("errCode")?.trim();
  if (errCode !== "0") return undefined;

  const info = children.find((element) => element.localName === "DeviceInfo");
  const dpId = info?.getAttribute("dpId");
  const rdsId = info?.getAttribute("rdsId");
  const mi = info?.getAttribute("mi");
  const dc = info?.getAttribute("dc");
  if (!info || !dpId || !rdsId || !mi || !dc) return undefined;

  const score = resp.getAttribute("qScore")?.trim();
  if (score && !/^(?:\d{1,2}|100)$/.test(score)) return undefined;

  const hasNonEmptyElement = (name: string) =>
    children.some((el) => el.localName === name && Boolean(el.textContent?.trim()));

  return {
    qScore: score ? Number(score) : null,
    nmPoints: parseOptionalInt(resp.getAttribute("nmPoints")),
    fCount: parseOptionalInt(resp.getAttribute("fCount")),
    hasSkey: hasNonEmptyElement("Skey"),
    hasHmac: hasNonEmptyElement("Hmac"),
    hasData: hasNonEmptyElement("Data"),
    device: {
      dpId,
      rdsId,
      rdsVer: info.getAttribute("rdsVer"),
      mi,
      mc: info.getAttribute("mc"),
      dc,
    },
  };
}
