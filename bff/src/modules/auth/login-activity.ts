import { isIP } from "node:net";

export const unknownDevice = "Unknown device";

export function summarizeDevice(userAgent: string | undefined) {
  if (!userAgent) return unknownDevice;
  const browsers = [
    [/\b(?:Edg|EdgA|EdgiOS)\//i, "Edge"],
    [/\b(?:OPR|Opera)\//i, "Opera"],
    [/\bSamsungBrowser\//i, "Samsung Internet"],
    [/\b(?:Firefox|FxiOS)\//i, "Firefox"],
    [/\b(?:Chrome|CriOS)\//i, "Chrome"],
    [/\bSafari\//i, "Safari"],
  ] as const;
  const platforms = [
    [/\b(?:iPhone|iPad|iPod)\b/i, "iOS"],
    [/\bAndroid\b/i, "Android"],
    [/\bWindows\b/i, "Windows"],
    [/\b(?:Macintosh|Mac OS X)\b/i, "macOS"],
    [/\bCrOS\b/i, "ChromeOS"],
    [/\bLinux\b/i, "Linux"],
  ] as const;
  const browser = browsers.find(([match]) => match.test(userAgent))?.[1];
  const platform = platforms.find(([match]) => match.test(userAgent))?.[1];
  return [browser, platform].filter(Boolean).join(" · ") || unknownDevice;
}

export function maskLoginIp(value: string | null) {
  if (!value) return null;
  const address = value.split("/")[0]!.replace(/^::ffff:(?=\d+\.)/i, "");
  switch (isIP(address)) {
    case 4:
      return `${address.split(".").slice(0, 2).join(".")}.×.×`;
    case 6:
      return `${address.split(":").slice(0, 2).filter(Boolean).join(":") || ":"}:…`;
    default:
      return null;
  }
}

export function signInKey({ mfaAt, expiresAt }: { mfaAt?: number; expiresAt: number }) {
  return mfaAt === undefined ? undefined : `${mfaAt}/${expiresAt}`;
}
